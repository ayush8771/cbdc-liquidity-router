# Release Readiness — the twelve official Phase 3 exit criteria

**10 December 2026 scope update.** The owner chose private academic demonstration as the completion target. Use the [academic demo guide](PRIVATE_ACADEMIC_DEMO.md) for current acceptance and startup. This document retains the earlier Option B exposure assessment and the remaining requirements for any future change of scope.

**Status: `[ASSESSMENT. Approves nothing, passes no gate, authorizes no
deployment.]` v1.1, 8 December 2026.**
Assessed against **`origin/main` = `5e243ac`** (PR #47, merged 7 December 2026).
**Prepared under D-26: no independent human review exists, and D-20 is NOT
satisfied.**

Criteria 1 to 6 are `[ROADMAP]`, `PHASE3_SCOPE.md` §8.1. Criteria 7 to 12 are
`[APPROVED]` 24 November 2026, §8.2.

Objective being assessed against: **Option B — a production-oriented research
pilot with an authorized deployment.**

**No evidence was produced for this document.** Every figure is from a recorded
run on a named commit; nothing was re-run.

---

## Verdict in one line

**Ten of twelve criteria are MET. One is PARTIAL (criterion 10). One is NOT MET
(criterion 5).** Both of the two open ones turn on the same thing: a second
person. The pilot is technically complete and governance-blocked.

> **v1.1 corrects v1.0 on three points.** The tally is **10 / 1 / 1** — v1.0's
> summary line said 9 / 1 / 2, which contradicted its own table. Criterion 1 now
> records **two** Gate 3 sources, not one. Criterion 2 records the GOV.UK **D-1
> licensing decision as RESOLVED** (**L-G1′**). The post-merge CI record in the
> release gate is also final.

> **Dated addendum, 8 December 2026 — NO VERDICT CHANGES.** The consolidated
> round-2 finalization work (`PHASE3_OPTION_B_FINALIZATION_ROUND2.md`, branch
> `release/option-b-finalization-2` from `cfc699e`) closed implementation gaps
> that several criteria *mention* without changing what any criterion requires:
> **D-F2**'s fail-closed restore (criterion 5's recovery half), **N-3**'s HSTS
> start-up guard, **T-13** and the engine-isolation overlay (criterion 5's
> isolation half, **stages 1 to 3 only**), **D-F5**'s origin refusal of
> `/metrics` and `/ready`, the retention position (**N-8**), and the OpenAPI
> reconciliation (criterion 8's neighbourhood, Phase 2 **M0**).
>
> **Second addendum, 8 December 2026, after the owner's decisions.** **Criterion
> 10 moves from 2 of 4 to 3 of 4**: Gate 1 is **DECIDED-CLOSED**, which is what
> the criterion asks for — a *decision*, with its rationale. Nothing else moves.
> **Criterion 5 is still NOT MET**; **criterion 9's figures are still 3.7-S's,
> measured without TLS**, even though the TLS checks now run in CI
> (`phase3-hardening` run 47997106240: tls 24/24, faults 32/32, egress 27/27 and
> 26/26, drills 58 passed, restore 9/9, verdict `RESULT: OK`) — **a green
> hardening run is not release-security acceptance evidence**, and its own H-5
> summary says so. Retention's **R-1 is decided** and the maintenance path is
> evidenced **on disposable databases only**, so **N-8 stays MANDATORY and
> UNMET**. The OpenAPI files are the owner's **normative candidates** with the
> independent sign-offs **not** claimed, so **Phase 2 M0 stays OPEN**.
>
> **Criterion 5 stays NOT MET** — its exposed half needs **Gate 4** and
> **E-8**, which **D-26 §1.1** says solo approval cannot substitute for — and
> **criterion 10 stays PARTIAL**, two of four gates decided, until **Gate 1** is
> recorded (**D-F9**, free, recommended: DECIDED-CLOSED). **The tally is
> unchanged: 10 MET, 1 PARTIAL, 1 NOT MET.** No criterion was raised on the
> strength of self-certified developer-machine evidence, and none may be.

| # | Criterion | Verdict |
|---|---|---|
| 1 | Approved live sources integrated, with limitations and provenance | **MET**, for **two** sources |
| 2 | Freshness, outages, stale values and invalid events handled explicitly | **MET** |
| 3 | Streaming updates reach the application and dashboard reliably | **MET** |
| 4 | Inference observable, versioned, with a documented fallback | **MET** |
| 5 | Security, auditing, monitoring and deployment tested and documented | **NOT MET** |
| 6 | No unsupported claim that simulated bridge state is real telemetry | **MET** |
| 7 | Every presented value carries a provenance and freshness label | **MET** |
| 8 | No user-facing claim exceeds Phase 1 evidence or breaks §4.2 | **MET** in code; the wording limit is not formally adopted (`G1-B`) |
| 9 | The latency budget is a recorded number and load tests measure against it | **MET** |
| 10 | Each gate has a written decision record, with any waiver and rationale | **PARTIAL — 3 of 4** since 8 December 2026. **Gate 1 is DECIDED-CLOSED** (**D-F9**, `PHASE3_GATE1_APPROVAL.md` v1.1: G1-A declined, G1-B/C moot, activation preserved through a fresh G1-A plus G1-C). Gate 2 **APPROVED**, Gate 3 **APPROVED** for two sources. **Gate 4 alone is undecided**, and it is undecidable without **E-8** |
| 11 | Criterion 1 met only by Gate-3-passed providers at 3.3-L; status documents name the exit reached | **MET**, with one documentation conflict |
| 12 | The pilot boundary holds: no funds, no settlement, no real CBDC ledger | **MET** |

---

## 1. Approved live sources are integrated with documented limitations and provenance — **MET, for two sources**

**Evidence.** Gate 3 approved 5 December 2026 for `ecb.fx.reference`, EUR/USD,
`fx_rate`, `scheduled`, `real`, private environment only
(`PHASE3_GATE3_APPROVAL.md` v1.0, binding conditions **L-C1 to L-C5**, waivers
**W-A** and **W-B**). **3.3-L is REACHED** on `bac3c97`, so criterion 11's
"L exit, not an S exit" test is satisfied. One provider request has been made
and succeeded: EUR/USD **`1.0801`**, published **2026-12-04T15:00:00Z**, fetched
5 December 10:54:30 UTC through the A-7 proxy, HTTP 200, `text/csv`, 133 bytes,
body SHA-256 `19ee5c1a…3021`, basis `published`, one transport call, no
credential (keyless interface). Record:
`infra/ecb_fetch/evidence/ecb_single_fetch_20261205T105430Z.json`.
Provenance is structural: labelling is driven by the envelope's
`provenance_class`, never a constant (the **W-1** fix), with `neverLive` on both
classes and an unknown source **refused, not defaulted**.

**The second approved source.** `govuk.bank_holidays`, event type
**`bank_holiday` only**, endpoint **`https://www.gov.uk/bank-holidays.json` and
no other GOV.UK path**, `scheduled` at **at most one fetch per day**,
provenance class `real`, keyless, **OGL v3.0** — approved 6 December 2026
(`PHASE3_GATE3_GOVUK_DECISION_PACK.md` v1.2, decisions **D-2 to D-11**, under
**L-G1 to L-G8** and **W-1**). **3.6-L is reached on it**: one GOV.UK request
was made and succeeded, and the captured item was approved by an authenticated
human reviewer, writing one real `KnowledgeUpdate` row. Durable record:
`infra/govuk_fetch/evidence/review_knowledge_write_20261207T142220Z.json`.
**Display of a GOV.UK value stays BLOCKED** under **L-G1′**. **L-G8 is CLOSED**
— corrected 8 December 2026: the official OGL v3.0 and GOV.UK terms PDFs were
supplied by the owner on 7 December 2026 and are archived in-repo
(`docs/phase3-evidence/d1_ogl/`), so the attribution wording is retrieved and
recorded rather than unread (`PHASE3_36L_D1_LICENSING_EVIDENCE.md` v1.1).

**Limitations carried.** Two sources, one event type each, two real values. Egress
confinement is **this adapter's** (`internal: true` network, no gateway, a
CONNECT-only proxy admitting one host on 443; **22/22** plus **23/23** from
inside the service container) and **AD10-D1's B-4 design stays open** (N-13).
The allowlist stays at **one** host; **K-5 was refused**. The TARGET calendar
covers **2026 and 2027 only** — an uncovered year is a **refusal**. The
third-party licensing residual is **accepted, not resolved** (N-10, L-C5).
**D-20 is not satisfied** (N-14).

**Corrected 8 December 2026.** This paragraph described
`https://www.gov.uk/bank-holidays.json` as a **candidate only** with an
**unverified licence**. Both halves are superseded: **Gate 3 approved it on
6 December 2026** (`PHASE3_GATE3_GOVUK_DECISION_PACK.md`, `bank_holiday` only,
private environment only, under **L-G1 to L-G8** and **W-1**), and the
**licence is verified from the official text** — **L-G8 is CLOSED** on the OGL
v3.0 and GOV.UK terms PDFs archived under `docs/phase3-evidence/d1_ogl/`
(`PHASE3_36L_D1_LICENSING_EVIDENCE.md` v1.1). What **does** still stand: GOV.UK
calls it an **unsupported API that may change without notice**, coverage runs
1–2 years ahead so an **uncovered year must stay a refusal**, and **GOV.UK
dashboard display remains BLOCKED** under **L-G1′**. A **third** source would
need a Gate 3 approval of its own.

---

## 2. Data freshness, source outages, stale values and invalid events are handled explicitly — **MET**

**Evidence.** Per-source freshness profiles with an **unknown source refused,
not defaulted**; the ECB profile is fresh to **1.5 days**, withdrawn at **7**,
`live_max_age_ms: null` so **never Live** (3.5-L). A malformed instant
**withholds the value**, and the panel renders `Published <instant>` in a
`<time>` element — Gate 3's binding **L-C1**, which a pre-grant review found
unmet and which was fixed before the grant. The fresh/stale/unavailable flavours
are exercised by `e2e/p3_browser_acceptance.py`. Invalid events are
**quarantined** in a durable append-only store (3.6-S **P-4**). Late events
have a **per-source horizon** — `ecb.fx.reference` takes **7 days**, every other
source the unchanged 24 h (3.4-L **F-1**), so a publication older than a weekend
is stored as late rather than silently dropped. Outage, suspension and ceiling
handling plus the fault set **T-1 to T-6** are in 3.3-L; **real** TLS, DNS,
socket-reset, redirect and CONNECT-refusal faults were exercised in 3.7-L
(**32/32**), classification read from the adapter's own report. 3.7-L also fixed
a real defect found by that work: a connection dying mid-body returned a
**complete 200 with a short body**, a truncated prefix that could parse as one
CSV row and be **accepted as a value**; a missing `Content-Length` is now the
same whole-response rejection, with no threshold relaxed.

**The GOV.UK licensing condition, resolved.** Gate 3 approved
`govuk.bank_holidays` with **D-1 UNRESOLVED and display BLOCKED** by **L-G1**,
because the OGL attribution wording had not been verified from the licence text
itself. **D-1 was RESOLVED on 7 December 2026** on the owner's OGL evidence, as
**L-G1′**: the payload is released to an **authenticated reviewer** with the
exact attribution, the licence link and the non-endorsement statement,
**fail-closed** — and the **dashboard path stays blocked and untouched**. This
is what made full 3.6-L possible, and it closed the structural blocker that
Gate 3 then covered `fx_rate` only while the review intake accepts
`announcement` and `bank_holiday` only.

**Limitations carried.** **AD-9 has no display state for "closed, not
failing"** — the adapter has one and reports it; nothing renders it (N-5).
**AD-12 §6.2's `fx_rate` quarantine release stays `[OPEN]`**, with no release
workflow (N-11, 3.6-S L-5). The **`le_24h` bucket is a mislabel** for a 3-day-late
publication (an AD-2 metric contract, unauthorized to change). The intake does
**not recompute** `payload_sha256` (3.6-S L-6).

---

## 3. Streaming updates reach the application and dashboard reliably — **MET**

**Evidence.** `phase3-load.yml` run **47485192798**, commit **`e6582bd`**, all
three jobs green on a GitHub-hosted runner — the **first ever dispatch**.
Sustained: **20.00 events/s over 300 s**, 6 001 events, arrival p95 **221.6 ms**
over 7 248 frames, **T1 → T6 p95 217.4 ms over 2 416 samples**. Burst:
**1 000 events** — the 100 events/s schedule's exact 10 s count, nothing
dropped — **99.01 events/s over a 10.1 s window**, **recovery after 1.77 s**,
T1 → T6 p95 **48.0 ms**; **13/13** and **14/14** assertions, both defect
counters **zero**. The burst T1 → T6 is the figure that **failed** before 3.7-S
(p95 1226.5 and 1297.5 ms recorded); the cause was
`HandoffSpool.acknowledge()` rewriting the whole spool file under the producer's
lock every pass, fixed by amortizing the compaction (`04d53fc`) with
`write`+`flush`+`fsync` per append and AD-3 H-5 intact — **the same assertion
now passes and no threshold was relaxed**. Reconnect-to-render was measured on
the **real client to the paint**, per recoverable cause of AD-1 §3.3.2: p95
**14.7 / 18.5 / 7.8 / 17.2 ms**, all ten samples p95 **18.5 ms** of 5 000.
**A-4**: 40 concurrent attempts, the 20-stream ceiling, **no eviction**, slots
released; a non-reading client destroyed after 237.8 s with **C-2** firing and
the neighbour untouched. **A-10**: **70/0** with every 3.4-S/3.5-S/3.6-S feature
on at once, backend as `cbdc_app`, through real Nginx. Real data has travelled
the path: 3.4-L stores, replays and distributes the captured EUR/USD value on
the observed reader's connection, and 3.5-L displays it labelled **REAL**
(**31 passed, 0 failed, RESULT: OK** plus the Chromium test).

**Limitations carried.** Delivery is **at-least-once with an idempotent
effect**, never exactly-once. **P-12** — the handoff drains ≤ 100 events per
pass at one pass per second against the 100/s burst, so **no drain headroom**;
the backlog would reach the 12 000 bound in about two minutes (**S-2**
pre-acceptance loss), harmless only inside §6.2's 10 s burst. A full spool
**refuses** new events and counts that loss pre-acceptance. **Distribution is
in-process and is NOT wired into the running service** — no production code
constructs a replay reader. **L-N3** — `e2e/p3_load.py`'s producer-rate check
prints the **target** and passes within a 15% band, so no figure may be read
from its label.

---

## 4. Model inference is observable, versioned and has a documented fallback path — **MET**

**Evidence.** Phase 2's inference service is versioned
(`GET /api/v1/meta`), health-probed, and has a documented fallback;
`INFERENCE_MODE=mock` returns 503 on every inference-backed route. 3.7-S added
the observability surface (`OBSERVABILITY`, off by default; `/metrics` behind
`OBSERVABILITY_TOKEN` with a 32-character floor and a constant-time compare) and
the thirteen §7.3 alert rules, five of which were **fired for real** in 3.7-L
against the real registry, store, poller, collector and metrics surface, each
with a negative control and both defect counters zero.

**State of the experimental policy.** `ppoProjected` is **disabled**:
`services/inference/config/approved_checkpoints.json` is `{"approved": []}`, no
checkpoint is mounted, `GET /api/v1/meta` reports
`enabled: false, status: "experimental", checkpoint: null`; an analyst gets
**409 `POLICY_DISABLED`**, a viewer 403, and in a comparison it is `skipped`,
not an error. Enabling it is **Gate 1**, which has **not passed**, plus a
separate activation authorization (**G1-C**).

**Limitations carried.** **BL-5** — three alert windows (Q-1 15 min, F-1 24 h,
L-1/L-2 5 min) **cannot be covered by any test** and rest on
`metricsAlerts.test.ts`; of the thirteen alerts, five were asserted silent only
until 3.7-L fired them, so **L-A2** is discharged for those five and the
untestable windows remain. **Engine pool defaults are undecided** (Phase 2
arch §11.6). **No capacity or latency evidence under TLS.**

---

## 5. Security, auditing, monitoring and deployment procedures are tested and documented — **NOT MET**

**This is the criterion that blocks release.** Its private half is complete; its
exposed half cannot be completed by the owner alone.

**What is met.**

- **Authentication and sessions.** Real OIDC through Keycloak end to end; the session cookie over private TLS is **`path=/; Secure; HttpOnly; SameSite=Lax`**, with a **paired control** that makes it evidence — the flow cookie from the same `GET /api/v1/auth/login` is `Secure` over TLS and **not** over the same stack's plaintext listener, one stack, one code path (`isSecureRequest`), two answers (**10/10, RESULT: OK**). Keycloak published no port. **L-10 CLOSED.**
- **TLS and HSTS privately** (**E-7**, **M-7**): `e2e/p3_tls.py --up` **24/24, RESULT: OK** — the six headers exactly once, the CSP byte-identical to the plaintext server's, an untrusting client refused **on verification**, TLS 1.1 refused by the server with `TLSV1_ALERT_PROTOCOL_VERSION`, and the plaintext listener still answering and carrying no HSTS. `tls.conf.template` is **not in the image**; a default build has **no TLS listener**. Certificates are generated at run time outside the checkout, valid one day, **never committed**.
- **Privilege model.** `verify-db-roles.mjs` green; **107/107** live privilege checks at 3.4-L; **101/101** plus **14/14** at 3.3-L; **43/43** append-only checks at 3.6-S. **AD11-D5 provenance isolation is live for `ObservationEvent`**: two views, `cbdc_app` narrowed, the read-only `cbdc_obs_reader_observed` role, asserted live in 3.5-L. Every grant is minimal and derived statement by statement (`PHASE3_37S_HANDOFF_GRANT.md`, `PHASE3_34L_REPLAY_GRANT_PROPOSAL.md`): **no DELETE, no TRUNCATE, no new role, no schema change**, and `cbdc_retention` **granted nothing**. **Corrected 8 December 2026 and measured live (29/29):** `cbdc_retention` is **not** granted nothing — `db-roles.sql:293` gives it `SELECT, DELETE` on `Session` and `SecurityEvent` — and `cbdc_app` holds `DELETE` on `Session` by the AD-10 §5.6 exception. Both are **KEPT** by owner decision **R-5 (option A, private use)**, with the disclosure standing. What holds, per table: **no application role may `DELETE` from `AuditLog`, `ContextClaim`, `ReviewRecord`, `KnowledgeUpdate`, `QuarantinedEvent` or `ObservationEvent`**, and no long-running service receives the `cbdc_retention` credential.
- **Auditing.** Append-only by privilege across the quarantine, review, reviewer, `KnowledgeUpdate`, `AuditLog` and `SecurityEvent` families. **D-2** is structural: the intake **refuses the `reviewer` role**, so self-review is impossible and **no waiver exists**. A review mutation is **atomic with its `SecurityEvent`**, rolling back to 503 on a logging failure.
- **Egress confinement.** **A-9 T-5** asserted from **inside** the service container (**23/23**); direct outbound impossible even to the allowlisted host.
- **Recovery, documented and tested.** Drills **R-1 to R-7** plus a PostgreSQL-consistent backup and restore, re-run on the TLS configuration (`p3_drills.py --tls`: **57 passed, 0 failed**). **The privilege half of recovery is now MET**: `restore_privileges_check.py` (**8/8, RESULT: OK**) measured that `pg_restore` restores **0 of 32** grants, and `PHASE3_AD8_BUDGETS.md` §8.3.1 (v0.9) now records R-5's **three** steps — restore, **re-apply the unchanged `db-roles.sql`** via `apply-db-roles.mjs`, then **`verify-db-roles.mjs` green BEFORE restarting the services**, verification first because a backend started against a grant-less database fails with `permission denied` at its first query and reads as an application fault. **L-3 and L-14 CLOSED.**

**What is NOT met.**

| Gap | Why it cannot be closed here |
|---|---|
| **The exposed half** — security, auditing, monitoring and deployment tested and documented **for the exposed pilot** | **Gate 4** (D-6, D-16) and **E-8**, an external security review. **D-26 §1.1: solo approval cannot substitute.** This is **BL-6** |
| **No deployment exists** | Nothing runs beyond host loopback. A runbook can be written (**D-F8**); a deployment cannot be authorized |
| **`infra/scripts/db_backup.py:47-48`** still carries `--no-privileges` on both `DUMP_ARGS` and `RESTORE_ARGS` | Removing it is a change to the recovery path, **explicitly not authorized** (`PHASE3_AD8_BUDGETS.md:690`). The documented three-step R-5 is the control |
| **The drills drive the plaintext loopback port** of the TLS configuration | Recovery is evidenced *on* the deployable configuration, not every step re-driven over TLS |
| **`verify-db-roles.mjs` is not re-run inside the drill stack** | That stack never had `db-roles.sql` applied; applying it there is the privilege change criterion 6 forbids. Needs its own proposal |
| **AD-10's catalogue gap** — §6's Events row and AD11-D8's action set omit the case-(a) mutations §6 demands events for; `boundary` is the backend's class, not AD-5 §7.1's; `auth_failure` appears in no path | Documentation amendment, **D-F4** |
| **`/ready` is unauthenticated** | Deliberate — a token can never block a restart. Its exposure is a Gate 4 matter |
| **Retention is unenforced outside disposable fixtures** | R-1 adopted the written schedule. N-8 remains mandatory and unmet. R-5 option A retains existing private grants. |
| **No capacity or latency evidence under TLS** | Criterion 9's figures were measured **without** TLS |
| **L-13 — none of the TLS, live-fault, egress-service or restore checks runs in CI** | Every figure is developer-machine evidence. **D-F6** proposes a dispatch-only workflow. **L-12** — `gen_tls_cert.sh` needs OpenSSL ≥ 3.5 |
| **L-15** — one login and two cookies were read, with **no browser involved** | Accepted |
| The **TLS hop collapses AD10-D7's per-IP `limit_req` zones** to one bucket | Already a weak shared bucket; the backend's per-user limit is the real control |

---

## 6. The system makes no unsupported claim that simulated bridge state is real telemetry — **MET**

**Evidence.** Labelling is driven by the envelope's `provenance_class`, never a
constant — the **W-1** fix, with the four dashboard rows reading **SIMULATED,
REAL, SIMULATED, SIMULATED**, L-C1 and L-C2 rendered beside the value, and
`neverLive` on both classes. A pre-grant review of 3.5-L caught the inverse
defect in the claim path, where a displayed-context claim recorded the constant
`"SIMULATED"` and would have stored **the inverse of what a person saw** in an
append-only row; it was fixed before the grant. **D-15** keeps routing
simulation-based, **D-10** forbids raw PPO anywhere, and the §4.2 wording limits
forbid "best route", "optimal" and any claim of production reliance. Only
**one** real value exists in the system and it is labelled **REAL** from its own
envelope.

---

## 7. Every value presented to a user carries a provenance and freshness label — **MET**

**Evidence.** 3.5-L: per-source freshness profiles with an **unknown source
refused, not defaulted**; the ECB profile fresh to 1.5 days, withdrawn at 7,
never Live; `Published <instant>` in a `<time>` element; a malformed instant
**withholds the value**. The display path holds **no durable cursor** — it
re-derives state each pass from `source_timestamp`, so the cursor-loss class
cannot arise and 3.4-L's accepted L-1 interference cannot be shared.
Verified live on real PostgreSQL with `db-roles.sql` applied, the backend as
`cbdc_app`, the observed family on `cbdc_obs_reader_observed`, through real
Nginx: **31 passed, 0 failed, RESULT: OK**.

**Limitation carried.** Displayed context is captured **only while a dashboard
is open**, and a claim is a claim, never proof (AD-7 §8). **N-4** is only partly
met — the restart cause, not each recoverable cause. `OBSERVED_DASHBOARD` is
**off by default**.

---

## 8. No user-facing claim exceeds the Phase 1 evidence or breaks a §4.2 restriction — **MET in code; the wording limit is not formally adopted**

**Evidence.** `PHASE3_GATE1_APPROVAL.md` §5 fixes the permitted and forbidden
wording: experimental only, never the default, amount-based reward labelled as
such, placeholder weights labelled, **no claim that PPO is liquidity-aware or
beats the waterfall**, no raw PPO (**D-10**), no "best route" or "optimal", no
production reliance. The shipped UI makes no PPO claim at all, because
`ppoProjected` is disabled. Phase 2's status page carries the Phase 1 findings
verbatim.

**Gap.** **`G1-B` — the §5 wording limit is `☐ not decided`.** The constraint is
honoured in code today only because the policy is disabled. If Gate 1 ever
opens, G1-B must be decided first. **Not a blocker while `ppoProjected` stays
disabled.**

---

## 9. The latency budget (AD-8) is a recorded number, and load tests measure against it — **MET**

**Evidence.** As §3. `PHASE3_AD8_BUDGETS.md` records the budgets; the **first
ever dispatch** of `phase3-load.yml` (run 47485192798, `e6582bd`) measured
against them, all three jobs green. AD-8 §6.2's envelope — **20/s sustained,
100 burst** — was driven in full. Segment budgets §3.1, §3.2 and §3.4 are
measured; T6 is instrumented behind the harness-only `VITE_T6_PROBE`, closing
**E-3 / gap 1a**. **E-4** and **E-9** are discharged by this run.

**Limitations carried.** The figures were measured **without TLS**. 3.5-L's
earlier figures were single-host with no competing load — **not production
numbers** — and T1 → T6 is a **measurement, not a bound**, never merged with the
composed lower bound. **L-N3**'s labelling defect means no figure may be read
from the load driver's printed label.

---

## 10. Each gate has a written decision record, including any waiver and its rationale — **PARTIAL (2 of 4)**

| Gate | Record | Verdict |
|---|---|---|
| **Gate 1** | `PHASE3_GATE1_APPROVAL.md` **v1.0** | **Prepared, not decided.** `G1-A`, `G1-B`, `G1-C` all `☐`. **Criterion 10 is unmet for Gate 1** until a decision — including a decision to leave it closed — is recorded |
| **Gate 2** | `PHASE1_GATE2_DECISION_RECORD.md` **v1.3** | **Written and decided** 6 December 2026, O-1 to O-5, limitations L-1 to L-9 **part of the grant**, D-20 disclosed as unsatisfied. **Met** — but see §11: two later documents contradict its status |
| **Gate 3** | `PHASE3_GATE3_APPROVAL.md` **v1.0** | **Written and decided** 5 December 2026, AD-13 §3.1 template, binding conditions L-C1 to L-C5, **two waivers** W-A and W-B with rationale, wording review completed. **Met** |
| **Gate 4** | **none** | **No record exists.** Not even prepared. **D-F8** proposes preparing the pack now; the decision needs **E-8** |

**To close criterion 10:** record a Gate 1 decision (any of the three options,
including "stays closed"), and prepare the Gate 4 pack. The Gate 4 *decision*
cannot be recorded until **E-8** exists.

---

## 11. Criterion 1 is met only by providers that have passed Gate 3 and reached 3.3-L; status documents say which exit each milestone has reached — **MET, with one documentation conflict**

**First half: met.** Criterion 1 rests on **two** sources, each of which passed
Gate 3 and reached an **L** exit: `ecb.fx.reference` at **3.3-L** and
`govuk.bank_holidays` at **3.6-L**. No synthetic exit is counted toward it.

**Second half: met in substance.** The milestones reached are, and are recorded
as: **S** — 3.3-S, 3.4-S, 3.5-S, 3.6-S, 3.7-S; **L** — 3.3-L, 3.4-L, 3.5-L,
3.6-L (full, granted and closed 7 December 2026), 3.7-L. 3.2 is **content-ready
on P-3 and has deliberately not formally exited**. Each has a
`docs/PHASE3_*_EXIT.md` carrying its own non-claims and limitations.

**The conflict that must be resolved.** Three documents on `main` disagree about
**Gate 2**: `PHASE1_GATE2_DECISION_RECORD.md` v1.3 says **APPROVED** (6
December); `PHASE3_36L_ACCEPTANCE_AND_APPROVAL.md` v3.0 and the `CLAUDE.md`
status paragraph say **CLOSED** (7 December); `PHASE3_GATE2_READINESS.md` (6
December) records E2-1 as *"exactly one fact, and it is not a real one"*, which
is **stale** — `data/knowledge/regulatory_facts.json` on `main` holds **five
entries, four `verified: true` / `real_regulation` / `informational`**, so E2-1
and E2-2 are met and **E2-4 (P5) is decided: No**. Since scope §6 makes a
knowledge write a **Gate 2** capability and full 3.6-L was granted on a
**completed** knowledge write, the two readings are not interchangeable.
**This is reconciled, not open.** `PHASE1_GATE2_DECISION_RECORD.md` v1.3 is the
only document that *decides* the gate, and it decides it **APPROVED**; the other
two statements are carried-forward boilerplate written after it, and the
readiness assessment predates KP-1. **Gate 2 is not reapproved** — **D-F0** in
`PHASE3_FINALIZATION_PLAN.md` is a documentation correction to three files, with
no term of the 6 December decision changed.

Also superseded by the merge, and harmless: the *"no PR, no `main` merge"* lines
in `PHASE3_37L_EXIT.md`, `PHASE3_36L_ACCEPTANCE_AND_APPROVAL.md` and `CLAUDE.md`.
They were true when written.

---

## 12. The pilot boundary holds: no movement of funds, no settlement, no connection to a real CBDC ledger, bridge or payment system — **MET**

**Evidence, structural rather than tested.** Routing is **simulation-based by
decision D-15**; bridge liquidity and congestion are **synthetic**; there is no
payment, settlement, custody or ledger integration anywhere in the codebase.
The only real-world connection the system has ever made is a **single keyless
HTTPS GET** for a published FX reference rate, through an egress-confined
CONNECT-only proxy admitting **one host**, and a **single GET** to GOV.UK for a
bank-holiday list. Both are read-only public reference data. The A-7 network is
`internal: true` with **no gateway**, so direct outbound is impossible even to
the allowlisted host (**22/22** plus **23/23**). Nothing is reachable beyond host
loopback (**D-16**), and every Phase 3 capability flag is **off by default**:
`OBSERVABILITY`, `CBDC_INGESTION_LOAD_MODE`, `OBSERVATIONS_HANDOFF`,
`CONTEXT_CLAIMS`, `OBSERVATIONS_ROUTE_STATUS`, `REVIEW_QUEUE`,
`OBSERVED_INGEST`, `OBSERVED_DASHBOARD`, `ECB_FX_ADAPTER`, the knowledge writer;
`VITE_T6_PROBE` is harness-only; `ppoProjected` is disabled; the OpenAPI files
are DRAFT.

---

## Release gate — what must be true before Option B ships

| # | Must be true | Status |
|---|---|---|
| 1 | **E-8** external security review exists | **BLOCKED** — needs a person who is not the owner |
| 2 | **Gate 4** decision record written and decided | **BLOCKED** on 1; the pack can be prepared now |
| 3 | **Criterion 5's exposed half** tested and documented | **BLOCKED** on 1 and 2 |
| 4 | The release commit carries **its own green CI** | **MET on `032e145`** (8 December 2026): `tests` **47911893858**, `phase2-integration` **47911893683**, `phase2-docker` **47911893837** and `phase3-observations` **47912070832** all **success**, the last **13/13 jobs on attempt 1** including the **AD-6 T-7 gate**. `phase2-stack` did not trigger (path filter), which T-7 treats as required-only-if-it-ran. History, for the record: **ADVANCED.** `D-F1` is implemented, so `tests` and `phase2-integration` are now dispatchable. Re-dispatched on `5e243ac`: `phase2-stack` **47902341276 success**, `phase2-docker` **47902350028 success**, `phase3-oidc-smoke` **47906830277 success**, `phase3-observations` **47906837826 FAILURE** — 11 of 12 jobs green, the failure being the **AD-6 T-7 gate**, which **failed correctly** because `tests` never started on this commit (`a required workflow never started for this commit: tests: not found yet`). **A deadlock until D-F1 merges:** `workflow_dispatch` is offered only from the default branch, so `tests` cannot be dispatched on `5e243ac` while D-F1 sits on a feature branch. Merging D-F1 and then dispatching `tests` and `phase2-integration` on the release commit is what closes this item |
| 5 | The three documents **reconciled to Gate 2's existing v1.3 decision** — *not* a reapproval | **OPEN** — three documentation edits (**D-F0**) |
| 6 | **Gate 1** decided, even if the decision is "stays closed" | **OPEN** — criterion 10 (**D-F9**) |
| 7 | Release notes carry the accepted limitations, the OpenAPI status and the **D-20 unsatisfied** disclosure | **OPEN** — drafting work, no decision needed |
| 8 | **N-3** — a real HSTS max-age for the exposed origin (today `max-age=60`, **BL-7**) | **OPEN.** A Gate 4 **prerequisite**, not a waiver |
| 9 | **N-4 / E-2** — B-4 and **T-13** positively tested, AD-10 §3.6 stages 1 to 4 | **OPEN.** A Gate 4 **prerequisite** |
| 10 | **Retention enforcement** under the written schedule | **OPEN.** R-1 adopted the per-table schedule. N-8 still requires an authorized enforcement target, privilege path and resolution of C-1. |

**Items 4 to 7 are hours of work; items 8 to 10 are days. Items 1 to 3 need one
competent second person, and nothing else will do.**

**Deliberately not on this list:** a release tag, a Gate 4 approval and any
exposure. Each belongs after item 1, not before it.
