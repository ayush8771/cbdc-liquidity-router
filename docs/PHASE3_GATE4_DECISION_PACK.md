# Gate 4 Decision Pack — exposure beyond the private development environment

**10 December 2026 scope update.** Gate 4 authorizes only the disposable loopback academic demonstration described in the [current owner decision](PRIVATE_ACADEMIC_DEMO.md#decision-record). The separate G4-A decision for exposure beyond private development remains closed. G4-E is outstanding and D-25 remains in force. This pack below remains the historical exposure assessment.

**Status: `[GATE 4 IS NOT OPEN, NOT APPROVED AND NOT CONDITIONALLY APPROVED.
Nothing here exposes, deploys, activates or authorizes anything. G4-B, G4-C and
G4-D were DECIDED by the owner on 8 December 2026 (see §7) and none of those
three decisions approves exposure: they REQUIRE the N-3 and N-4 prerequisites
without waivers, adopt research-only wording, and keep /metrics and /ready off
the exposed origin. G4-A — the gate itself — and G4-E — recording B-4 closed —
remain UNDECIDED, and G4-A CANNOT be decided today.]` v1.1, 8 December 2026.**
Branch `release/option-b-finalization-2`; prepared against `origin/main` =
`5e243ac` and updated against **`cfc699e`**. **Prepared under D-26: no independent human review of this document
exists, and D-20 is NOT satisfied.**

**This pack cannot be approved by the project owner.** Decision **D-26 §1.1**
states that solo approval cannot substitute for an external security review, and
**E-8** — that review — does not exist. Preparing a pack is not passing a gate;
`PHASE3_GATE1_APPROVAL.md` is the precedent for a prepared, undecided gate.

Written in the **AD-13 §3.1** common template so that, if and when **E-8**
exists, the decision can be recorded without rebuilding the evidence base.

---

## 1. AD-13 §3.1 common template

| Field | Content |
|---|---|
| **Gate, capability** | **Gate 4.** Unlocks making any component reachable **outside the private development environment**, including shared staging, LAN, tunnels, public demo URLs and a published metrics surface (**D-6**, **D-16**) |
| **Scope corrected** | Gate 4 governs **exposure**, not every private live milestone. Private live-transport work needs its own milestone authorization, which is how 3.3-L, 3.4-L, 3.5-L, 3.6-L and 3.7-L were done without it (`PHASE3_37S_EXIT.md` §7.1) |
| **Decision** | **UNDECIDED.** §7 |
| **Commit and artefacts** | This commit. No code, migration, privilege, role, schema, network or deployment change is part of this pack |
| **Evidence list** | §3 |
| **Not shown** | §4 — and §4 is why this pack cannot be approved yet |
| **Reviews** | **`review: none — E-8 absent`**. §6 |
| **Wording review** | Not performed; the exposed pilot's user-facing wording is **G4-C** |
| **Waivers** | **None sought.** §5 records what would have to be waived and recommends against waiving it |
| **Approver** | **Cannot be the project owner alone** (D-26 §1.1) |

---

## 2. What exposure is actually being sought

Deliberately minimal. Option B is a **production-oriented research pilot**, not
a product launch.

| # | Surface | Proposed | Not proposed |
|---|---|---|---|
| 1 | The web application and its API | A single **named, access-controlled origin** over **TLS**, reachable by a small enumerated set of authenticated users | No public URL, no search-indexable origin, no anonymous access |
| 2 | Authentication | **OIDC only**, through the project's Keycloak realm, with dev auth **absent from the pilot build path** (**P-3**) | No bearer-token dev auth on the exposed origin |
| 3 | The observation dashboard | Read-only, authenticated, with the existing provenance and freshness labels | No manual observation entry (**disabled** under D-26) |
| 4 | The review queue | Authenticated reviewers only, with the existing self-review refusal | No reviewer self-enrolment |
| 5 | `/metrics` | **Not exposed.** Container-loopback only, behind `OBSERVABILITY_TOKEN` | Publishing it is a separate decision (**G4-D**) |
| 6 | `/ready` | Unauthenticated, as today | — |
| 7 | The inference service | Not exposed. Reachable only from the backend on the internal network | — |
| 8 | The database | Not exposed. No published port | — |
| 9 | Policies offered | `cheapest_feasible` and `liquidity_aware_waterfall` | **`ppoProjected` stays disabled** — that is Gate 1, closed, plus a separate activation authorization (**G1-C**) |

**The pilot boundary (§1.2, exit criterion 12) is unchanged and is not part of
what Gate 4 would relax:** no movement of funds, no settlement, no connection to
a real CBDC ledger, bridge or payment system.

---

## 3. Evidence that exists

Every figure below is from a recorded run on a named commit. **Nothing was
measured for this pack.**

### 3.1 Transport and headers — AD-13 **G4-4**, partial

| Item | Evidence |
|---|---|
| TLS privately, with HSTS | `e2e/p3_tls.py --up` **24/24, `RESULT: OK`** (3.7-L S1): the six headers appear **exactly once**, the CSP is **byte-identical** to the plaintext server's, an untrusting client is refused **on verification**, TLS 1.1 is refused by the server with `TLSV1_ALERT_PROTOCOL_VERSION`, and the plaintext listener still answers and carries **no** HSTS |
| A real session cookie over TLS | `infra/scripts/oidc_tls_stack.sh` with `run_tls_cookie_checks.py` **10/10, `RESULT: OK`**: a real Keycloak login end to end, cookie `path=/; Secure; HttpOnly; SameSite=Lax`, `/auth/me` returning `u-analyst-1` on the `oidc` path, Keycloak publishing **no** port. The **paired control** is what makes it evidence: the flow cookie from the same `GET /api/v1/auth/login` is `Secure` over TLS and **not** over the same stack's plaintext listener — one stack, one code path (`isSecureRequest`), two answers |
| OIDC smoke in CI | `phase3-oidc-smoke` green, including the parameterised browser origin at its default |

### 3.2 Database roles and privileges — AD-13 **G4-2**

| Item | Evidence |
|---|---|
| The privilege model holds live | `verify-db-roles.mjs` green; **107/107** checks at 3.4-L; **101/101** plus **14/14 R-A to R-D** at 3.3-L; **43/43** append-only checks at 3.6-S; **8/8** in `restore_privileges_check.py` |
| AD11-D5 provenance isolation | **Live for `ObservationEvent`**: two views, `cbdc_app` narrowed to `INSERT` + `SELECT ("seq")` + the synthetic view, and the read-only `cbdc_obs_reader_observed` role. Asserted live in 3.5-L: `cbdc_app` **cannot** read the observed view; the observed reader **cannot** read the synthetic view, UPDATE or DELETE |
| Minimality | Every grant derived statement by statement (`PHASE3_37S_HANDOFF_GRANT.md`, `PHASE3_34L_REPLAY_GRANT_PROPOSAL.md`): **no DELETE, no TRUNCATE**, no `UPDATE` at all on `ObservationEvent`, column-scoped `UPDATE` on the two cursors only, **no new role, no schema change**, `cbdc_retention` **granted nothing** | **Scope corrected 8 December 2026:** those grant records are about the *handoff and replay* statements, and they are accurate. The **blanket** form of the claim is not: `db-roles.sql:293` gives `cbdc_retention` `SELECT, DELETE` on **`Session`** and **`SecurityEvent`**, and `cbdc_app` holds `DELETE` on **`Session`** (AD-10 §5.6). Measured, disclosed in `PHASE3_RETENTION_POLICY.md` §1.1, and **KEPT by owner decision R-5 (option A, private use)**. No application role may `DELETE` from any audit, review, knowledge, quarantine or observation table |
| Append-only auditing | The quarantine, review, reviewer and `KnowledgeUpdate` families are `SELECT, INSERT` and nothing else, so **no role can erase a quarantined item or a decision** |

### 3.3 Egress confinement — AD-13 **G4-3**, partial

| Item | Evidence |
|---|---|
| A-7, the ingestion side | The fetcher's Compose network is `internal: true` with **no gateway**; the only service on both networks is a **CONNECT-only proxy admitting one host on port 443**. **22/22, `RESULT: OK`**, including that **direct outbound is impossible even to the allowlisted host** |
| A-9 **T-5**, from inside the service container | **23/23, `RESULT: OK`** (3.7-L S3), with the adapter mounted and `CBDC_S3_SERVICE_CONTAINER=1`, so a missing mount **fails** |
| **Open** | **B-4 / E-2 remains open.** T-5 covers ingestion. T-13 has run with the opt-in inference overlay in private verification. AD-10 §3.6 still requires independent review, the full overlay-scoped matrix on the merged commit, and the owner's G4-E decision. D-25 remains in force for the D-24 slice. |

### 3.4 Monitoring, alerts and recovery

| Item | Evidence |
|---|---|
| Latency and load — exit criterion 9 | **MET.** `phase3-load.yml` run **47485192798**, commit **`e6582bd`**, all three jobs green: sustained **20.00 events/s over 300 s**, T1 → T6 p95 **217.4 ms over 2 416 samples**; burst **1 000 events** at **99.01 events/s**, recovery **1.77 s**, T1 → T6 p95 **48.0 ms**; **13/13** and **14/14** assertions, both defect counters zero |
| Alerts | Thirteen §7.3 rules. **Five fired for real** in 3.7-L (Q-1 at 9.1% quarantined, Q-2 two `event_id` conflicts, S-3 against a real `429`, B-1 `not_synthetic`, S-2 a permanent fault reported as `down`), each with a negative control and both defect counters zero |
| Drills | **R-1 to R-7** plus a PostgreSQL-consistent backup and restore, re-run on the TLS configuration: `p3_drills.py --tls` **57 passed, 0 failed** |
| Recovery, privilege half | `restore_privileges_check.py` **8/8, `RESULT: OK`** measured that `pg_restore` restores the tables and **0 of 32** grants. **AD-8 §8.3.1 (v0.9)** now records R-5's **three** steps: restore, re-apply the unchanged `db-roles.sql` through `apply-db-roles.mjs`, then **`verify-db-roles.mjs` green BEFORE restarting the services** |
| Real network faults | **Exercised** in 3.7-L S2 against loopback endpoints the check starts itself: real TLS handshake failures against expired, wrong-host and untrusted-CA certificates, a real resolver failure, a real **RST** mid-body, a real `302`, a real CONNECT refusal. **32/32, `RESULT: OK`**, classification read from the adapter's own report |

### 3.5 Provenance and claims — exit criteria 6, 7, 8

Labelling is driven by the envelope's `provenance_class`, **never a constant**
(the **W-1** fix), with `neverLive` on both classes, per-source freshness
profiles, an **unknown source refused rather than defaulted**, and a malformed
instant **withholding the value**. One real value exists and is labelled
**REAL**: EUR/USD **1.0801**, published 2026-12-04T15:00:00Z. The §4.2 wording
restrictions forbid any claim that PPO is liquidity-aware or beats the
waterfall, any raw PPO (**D-10**), "best route", "optimal" and production
reliance.

### 3.6 Approved providers — exit criteria 1 and 11

**Two** Gate 3 approvals, each for one source and one event type:

| Source | Event type | Record | State |
|---|---|---|---|
| `ecb.fx.reference` | `fx_rate` | `PHASE3_GATE3_APPROVAL.md` v1.0, 5 December 2026 | **3.3-L reached.** One request made and succeeded; value stored, replayed and **displayed** |
| `govuk.bank_holidays` | `bank_holiday` | `PHASE3_GATE3_GOVUK_DECISION_PACK.md` v1.2, 6 December 2026, under **L-G1 to L-G8** and **W-1** | **3.6-L reached.** **D-1 RESOLVED** 7 December on the owner's OGL evidence → **L-G1′**: the payload is released to an **authenticated reviewer** with the exact OGL v3.0 attribution, licence link and non-endorsement, **fail-closed**; **dashboard display stays BLOCKED** |

---

## 4. What is not shown — and why this pack cannot be approved

**This section is the decision.** Each row is a reason an external reviewer, not
the owner, must sign.

| # | Gap | Consequence for exposure |
|---|---|---|
| **N-1** | **E-8 does not exist.** No external security review of any part of this system has ever been performed | **Gate 4 cannot be decided.** D-26 §1.1 is explicit |
| **N-2** | **D-20 is unsatisfied on every grant** in the project's history. No independent human review exists anywhere | The entire evidence base in §3 is **self-certified**. It may well be correct; it is not independently confirmed |
| **N-3** | **PARTLY CLOSED, 8 December 2026.** HSTS stays `max-age=60` privately, deliberately (**BL-7**), but the deployment case is now **enforced rather than left to a reader**: `services/web/15-cbdc-hsts-policy.sh`, in the image's entrypoint, **refuses to start the container** when a non-loopback `WEB_HSTS_ORIGIN` is paired with a private-length policy (it requires `https`, `max-age ≥ 31536000` and `includeSubDomains`). 22 tests, six of them deployment-shaped misconfigurations that must refuse | **The failure mode is closed; the value itself is still the deployer's to set.** An external reviewer should confirm the chosen `max-age` and whether `preload` is wanted — it is deliberately **not** required, submission being effectively irreversible |
| **N-4** | **SUBSTANTIALLY CLOSED as evidence, 8 December 2026; the gate record is still the owner's.** **T-13 has now been run**: `infra/compose.engine-isolation.yaml` puts the engine on an `internal` network with an isolated gateway (the backend the only bridge), and `e2e/p3_inference_egress.py` ran the **shipped probe inside the real inference container** — **21/21, `RESULT: OK`**, 17 probe assertions, with positive controls proving the sentinels, the engine's own listener and a Docker-host listener reachable first, and the end-to-end API smoke still routing through the isolated engine. AD-10 §3.6 **stages 1 to 3** are therefore satisfied for probes 1 to 8 | **Stage 4 — the owner recording B-4 closed and retiring D-25 — has NOT happened, so `E-2` stays open.** The evidence is a developer machine, not CI (**L-13**), and the overlay is **off by default**, so the default stack is still the unisolated D-24 default |
| **N-5** | **No capacity or latency evidence under TLS.** Criterion 9's figures were measured **without** TLS | The exposed configuration's performance is unmeasured |
| **N-6** | **`E-9` rate limits in Gate 4's sense.** Functional checks pass (`run_rate_checks.py` 8/8); the **TLS hop collapses AD10-D7's per-IP `limit_req` zones into one bucket**, and nginx already sees the Docker gateway rather than the client (§5.3.1) | **Per-IP limiting is a weak control on an exposed origin.** The backend's per-user limit is the real one. An external reviewer should decide whether that suffices |
| **N-7** | **`/ready` is unauthenticated** and `/metrics` is loopback-only behind a token | Acceptable privately; **`G4-D`** is the explicit decision for the exposed case |
| **N-8** | **Mandatory and unmet.** R-1 adopted the schedule for all 17 table families. R-2/R-3 maintenance is owner-controlled, dry-run by default, and demonstrated only on disposable fixtures. R-5 option A retains the existing private grants. | Before exposure, resolve the authorized enforcement target and privilege path and the C-1 User deactivation prerequisite. Any persistent grant or enforcement change requires separate owner authorization. |
| **N-9** | **`E-12`, `E-13`, `E-5`, `E-14` open** — AD-11's separate schema, `cbdc_obs_writer`, the definer functions and append-only **triggers** are proposals; AD-6 is **not enforced on either half**; AD10-D14's definer function is preserved as a future design only; `confirmed: false` is unimplemented | Several controls described in the architecture are **designs, not controls** |
| **N-10** | **AD11-D5 is closed for `ObservationEvent` only.** Elsewhere synthetic and observed data are separated **by query and a CHECK constraint, not by privilege**, and the project's own rule is that **real observed data must not be admitted** on those paths | Exposure widens who can reach those paths |
| **N-11** | **`L-13`** — none of the TLS, fault, egress, drill or restore checks ran in CI when the figures were recorded; all are developer-machine evidence. **D-F6** adds a dispatch-only workflow, which does not retrospectively change how §3 was measured | Reproducibility of §3 is newly possible, not yet demonstrated on a runner |
| **N-12** | **`BL-5`** — three alert windows (Q-1 15 min, F-1 24 h, L-1/L-2 5 min) **cannot be covered by any test** | A misconfiguration on those paths would be unproven on an exposed system |
| **N-13** | **`P-12`** — the handoff drains ≤ 100 events per pass at one pass per second, so there is **no drain headroom** at the 100/s burst; the backlog would reach the 12 000 bound in about two minutes, with **S-2** pre-acceptance loss | Harmless inside a 10 s burst; an exposed system has no such guarantee |
| **N-14** | **No deployment has ever been performed.** Nothing has run beyond host loopback | §3 is evidence about a private stack, not about a deployment |
| **N-15** | **The research findings do not support a product claim.** PPO is **not** shown to beat the liquidity-aware waterfall and is **not** liquidity-aware on its own; data, liquidity and congestion are **synthetic**, all ending **2025-09-30**; reward weights are **λ = 1.0 placeholders**; the environment's reward accounting is flawed under liquidity shortage | The exposed pilot must present itself as research. §4.2's wording restrictions are the control, and **G4-C** adopts them for the exposed case |

---

### 4.1 Every remaining prerequisite, classified — 8 December 2026

The owner asked for the remainder to be assessed with the three kinds
**distinguished**, because they need different things: an **implementation gap**
is work this project can do; an **external-review requirement** cannot be
closed by any amount of implementation; an **accepted limitation** is carried
into the release with its disclosure.

| # | Prerequisite | Kind | State and what would close it |
|---|---|---|---|
| **N-1** | **E-8**, an external security review | **EXTERNAL REVIEW** | **Blocks `G4-A` outright.** D-26 §1.1 forecloses substituting the owner's approval. One competent second person |
| **N-2** | **D-20** on every grant | **EXTERNAL REVIEW** | Upgrades the standing of everything on record; blocks nothing technical |
| **N-3** | HSTS for a named origin | **IMPLEMENTATION GAP — now CLOSED as a mechanism** | The wrong combination **cannot start the container**. What remains is a **value judgement** for the deployer and E-8: the chosen `max-age`, and whether `preload` is wanted (deliberately not required) |
| **N-4** | B-4 / T-13 | **IMPLEMENTATION GAP, partly closed** | Probes 1 to 8 pass with a working negative control (**23/23**). Three things remain, all this project's own work: the evidence must run **in CI on the merged commit**; the overlay is **off by default**, so the control is not in force; and AD-10 §3.6 stage 2's named reviewers do not exist (**that part is an EXTERNAL REVIEW requirement**). Recorded as **G4-E**, undecided |
| **N-5** | No capacity or latency evidence **under TLS** | **IMPLEMENTATION GAP, now measured — see §4.2** | `e2e/p3_tls_load.py` (the `tls_load` job, 8 December 2026) measures request latency **TLS against plaintext on the same stack, interleaved**, SSE arrival latency over TLS, and the same under the authorized synthetic **`sustained`** mode (20 events/s; never `peak_a` or `peak_b`), against AD-8 §3.1 as a **necessary condition**. **It is NOT criterion 9's T1 → T6 chain** — T6 is a browser paint behind the harness-only probe and this driver opens no browser — so **criterion 9's figures remain 3.7-S's, measured without TLS**. What N-5 asked for and now exists: a figure for the TLS configuration |
| **N-6** | `E-9` rate limits in Gate 4's sense | **ACCEPTED LIMITATION, pending E-8's view** | The TLS hop collapses AD10-D7's per-IP zones into one bucket, which was already weak behind Docker's published ports. The backend's per-user limit is the real control. **An E-8 reviewer should decide whether that suffices** |
| **N-7** | `/ready` unauthenticated, `/metrics` behind a token | **CLOSED as a decision (G4-D)** | Neither is served on the exposed origin, enforced and mutation-checked. `/ready` stays open on the loopback listener deliberately |
| **N-8** | Retention unenforced outside disposable fixtures | **IMPLEMENTATION GAP, partly closed; MANDATORY and UNMET** | R-1 is decided, and R-5 option A retains the existing private grants. The maintenance path is evidenced on disposable databases only. Before exposure, resolve the privilege path, C-1 (a `User` deactivation timestamp), and the authorized enforcement target. |
| **N-9** | `E-12`, `E-13`, `E-5`, `E-14` — designs described as controls | **ACCEPTED LIMITATION** | AD-11's separate schema, `cbdc_obs_writer`, the definer functions and append-only **triggers** are proposals; AD-6 is **not enforced on either half**. Each needs its own authorization; none is sought |
| **N-10** | AD11-D5 closed for `ObservationEvent` only | **ACCEPTED LIMITATION** | Elsewhere synthetic and observed are separated **by query and a CHECK constraint, not by privilege**, and **real observed data must not be admitted** on those paths |
| **N-11** | `L-13` — the hardening checks were developer-machine evidence | **IMPLEMENTATION GAP, substantially closed** | `phase3-hardening.yml` runs on a runner (§4.2) and now carries **eight** jobs, including **`inference_egress`** (T-13, with its negative control), **`retention`** (disposable-database only) and **`tls_load`** (N-5). **It does not retrospectively change how §3 was measured**, and it is **not a required check**, by design |
| **N-12** | `BL-5` — three alert windows no test can cover | **ACCEPTED LIMITATION** | Q-1's 15 min, F-1's 24 h, L-1/L-2's 5 min. They rest on `metricsAlerts.test.ts` |
| **N-13** | `P-12` — no drain headroom at the 100/s burst | **ACCEPTED LIMITATION** | Harmless inside §6.2's 10 s burst; an exposed system has no such guarantee |
| **N-14** | No deployment has ever been performed | **BLOCKED BY N-1** | §3 is evidence about a private stack |
| **N-15** | The research findings do not support a product claim | **ACCEPTED LIMITATION, and now bounded by a decision** | **G4-C adopts research-only wording**, and **D-F9 removes the `ppo_projected` surface entirely** |

**Count:** **2 external-review requirements** (N-1, N-2, plus N-4's stage-2
review), **5 implementation gaps** of which 3 are now wholly or substantially
closed (N-3, N-4, N-8, and N-5 and N-11 remaining), **6 accepted limitations**,
and **2 closed by decision** (N-7, and N-15 bounded).

**The shape of the remainder has not changed: `G4-A` is blocked on one external
review, and no implementation moves it.**

### 4.2 `phase3-hardening` on a runner — the record

The workflow's **first ever** dispatch (run **47993494354**, on `main`) failed
**4 of 5** checks: the runner ships OpenSSL 3.0.13 so `tls` refused as designed
and `faults` crashed unguarded, `drills` failed on an uninstalled declared
dependency, and `restore` failed at its own baseline for a missing third role
URL. All four are fixed, and the corrected run is recorded in
`PHASE3_OPTION_B_FINALIZATION_ROUND2.md` §12.2. **A green hardening run is not
release-security acceptance evidence and must not be cited as such** (its own
**H-5** says so in every run summary).

## 5. Waivers

**None are sought, and none should be granted.** Two candidates were considered
and are recommended against:

| Candidate | Why not |
|---|---|
| Waiving **E-8** on the ground that the pilot is small and access-controlled | **D-26 §1.1 forecloses it.** An exposure decision taken without an external review is exactly the decision the project's own governance says the owner may not take alone |
| Waiving **N-3**, the short HSTS max-age, as "private-stack heritage" | It is a one-line configuration change with a real security purpose. **Fix it, do not waive it.** **G4-B decided exactly that on 8 December 2026: N-3 and N-4 are required, without waivers** |

---

## 6. Reviews

**`review: none`.** No independent human review of this pack, or of any
document it cites, exists. **D-20 is not satisfied. E-8 is absent.** Recorded
under **D-26**.

---

## 7. Decisions sought — all UNDECIDED, none decidable today

| # | Decision | State |
|---|---|---|
| **G4-A** | **Gate 4 PASSES** for the §2 exposure surface, on §3's evidence and subject to §4 | ☐ **not decided — BLOCKED on E-8** |
| **G4-B** | The §4 prerequisites **N-3** (a real HSTS max-age) and **N-4** (B-4 / T-13 positively tested) must be closed **before** exposure, not waived | ☒ **DECIDED, 8 December 2026: REQUIRED, NO WAIVERS.** The owner's words: *"Require N-3/N-4 without waivers."* **N-3**'s failure mode is now enforced at container start (`services/web/15-cbdc-hsts-policy.sh`); the **value** is still the deployer's and an E-8 reviewer's to confirm. **N-4**'s stages 1 to 3 are evidenced (T-13, 21/21), **stage 4 is NOT granted** — see **G4-E** |
| **G4-C** | The §4.2 wording restrictions are adopted as the limit for the exposed pilot, and the pilot presents itself as **research**, never as production | ☒ **DECIDED, 8 December 2026: ADOPTED — research-only wording.** The owner's words: *"adopt research-only wording."* §4.2's permitted and forbidden wording is the limit: experimental only, never the default, amount-based reward labelled as such, placeholder weights labelled, **no claim that PPO is liquidity-aware or beats the waterfall**, no raw PPO (**D-10**), no "best route" or "optimal", no production reliance. **Gate 1 being DECIDED-CLOSED (D-F9) removes the `ppo_projected` surface entirely**, so the restriction binds the baselines' presentation and any future G1-A |
| **G4-D** | Whether `/metrics` may be published at all on the exposed origin, and whether `/ready` stays unauthenticated there | ☒ **DECIDED, 8 December 2026: NEITHER IS SERVED ON THE EXPOSED ORIGIN.** The owner's words: *"keep /metrics and /ready off the exposed origin."* Enforced, not merely intended: `services/web/nginx.conf.template` refuses both exact paths with a `404` — verified live in the pinned nginx image and mutation-checked — and the surface is a second listener that **refuses any non-loopback bind at construction**. `/ready` stays open **on that loopback listener** so a token can never block a restart. **Publishing the metrics surface remains a Gate 4 capability and is not sought** |
| **G4-E** | **AD-10 §3.6 stage 4** — recording **B-4 closed** and retiring **D-25** on T-13's evidence | ☐ **not decided, and deliberately so.** The owner's words: *"Approve the default-deny inference-isolation design for private verification, not automatic closure… Close B-4 only when its documented criteria are genuinely satisfied."* §4's **N-4** row states what is and is not satisfied. **`E-2` stays OPEN** |

**Until G4-A is recorded by an approver who is not the sole developer, nothing
may be exposed beyond the private development environment.** `D-16` holds.
**G4-B, G4-C and G4-D are decided; G4-A and G4-E are not**, and neither G4-B's
nor G4-C's nor G4-D's decision approves exposure, a deployment or B-4's
closure.

---

## 8. What closing Gate 4 would and would not achieve

**Would:** satisfy the exposed half of **official exit criterion 5**, complete
**exit criterion 10** for the fourth gate, and permit an **authorized
deployment** — the final element of Option B.

**Would not:** change any research finding, open Gate 1, enable
`ppoProjected`, add a provider, relax the pilot boundary (criterion 12), or
convert any of §4's gaps into evidence.
