# Phase 3.7-S — implementation authorization (synthetic-only, private environment)

**Status: v1.1, 4 December 2026 — GRANTED.** The project owner answered §7's decisions on
**4 December 2026** (recorded verbatim in **§7.1**), which lifts **P-7** and **P-8**, the two
outstanding prerequisites, and starts the slices in the order **S1 → S3 → S2 → S4 → S5**.
**S6 (TLS and HSTS) is NOT granted** and stays deferred to 3.7-L behind Gate 4. Everything else in
this document — §3's acceptance criteria, §4's exclusions, §8's non-claims and §9's limitations —
is part of the grant unchanged. **3.7-S is NOT reached and is not claimed**: this is an
authorization to implement, and a 3.7-S exit would need its own evidence record.

**Status (v1.0, 4 December 2026, kept as the record of what was proposed): PROPOSED. NOT GRANTED.** Prepared under **D-26** (solo
governance: no independent human review) on branch `feature/phase3-target-b`. **No implementation
has begun and none is authorized by this document**: it is a proposal for the owner to decide, and
the §7 decisions must be answered **before any code**.

**All four capability gates remain CLOSED (D-18).** **Gate 4** governs every exposure beyond the
private environment and does not move here; **Gate 1** (`ppo_projected`), **Gate 2** (knowledge
writes) and **Gate 3** (providers and sites) are untouched. Operation stays **synthetic-only** in
the private development environment (**D-16**): no provider, site, credential, real transport,
egress, DNS resolution or non-loopback port. The **D-24 defaults are unchanged** — the generator
and `GET /v1/latest` stay the service default, `OBSERVATIONS_HANDOFF`, `CONTEXT_CLAIMS`,
`OBSERVATIONS_ROUTE_STATUS`, `REVIEW_QUEUE` and `VITE_T6_PROBE` stay off or harness-only,
`ppoProjected` stays **disabled**, and the OpenAPI files stay **DRAFT**
(`docs/PHASE2_API_CONTRACT.md` v0.4 normative). **ScrapeGraphAI and C-13 stay unapproved and are
excluded.**

**This proposes a bounded 3.7-S synthetic milestone, not milestone 3.7's official exit.** Official
exit criterion 5 — "security, auditing, monitoring and deployment tested and documented **for the
exposed pilot**" — needs **Gate 4**, and Gate 4 needs **E-8**, an external security review, which
**D-26 §1.1 says solo approval cannot substitute for**. That half is **3.7-L** and is **excluded
here** (§4 exclusion X-1). What 3.7-S can close is **official exit criterion 9** and the private
environment work scope §7.1 assigns to 3.7.

---

## 1. Approved inputs this milestone builds on

| Input | What it fixes for 3.7-S |
|---|---|
| `docs/PHASE3_36S_EXIT.md` §11 — **3.6-S REACHED** | The prerequisite table: **1 to 4 and 6's condition are MET**, and "**an authorization of its own**" is the **only outstanding one**. This document is that authorization, proposed |
| `docs/PHASE3_AD8_BUDGETS.md` — **approved as a whole document**, 3 Dec 2026 | §6.2 the event-rate envelope (**20/s sustained, 100/s burst for 10 s**, ≤ 500 subjects, 65,536-byte payload); §6.3 concurrency (3 per user, 20 total); §7.1 the metric catalogue; §7.2 what is never recorded; §7.3 alerts **L-1 … B-1**; §7.4 logs and traces; §8.1 recovery objectives; §8.2 graceful shutdown; §8.3 drills **R-1 … R-7**; §9 acceptance criteria **N-1 … N-16**; §10 clock discipline |
| `docs/PHASE3_AD11_AUDIT_PERSISTENCE.md` — approved as a document, **Part A preserved** | §7.3's Feeds column for 3.7. **Part A's 3.2 role subset is the only database enforcement in effect** and stays so |
| `docs/PHASE3_AD10_THREAT_MODEL.md` v0.3 — approved | **AD10-D8** TLS scope: **edge only, on one host**; §5.7 role allowlist; AD10-D19's no-waiver-path rule |
| `docs/PHASE3_AD9_FALLBACK_DEGRADATION.md` — approved as a document | §3 observation degradation (fresh / stale / unavailable, last-known-value withdrawal), §3.6 failure visibility, §4.2 **no silent policy substitution**, §4.3 refuse-to-route. **§4.3's other reading of O-10 stays PROPOSED and is not adopted** |
| `docs/PHASE3_AD1_ARCHITECTURE.md` **v0.7 — APPROVED** for the §2.2 placement and §8 mapping | **C-16** observability (metrics, logs, traces, alerts, health; zone **Z6**) and **C-17** deployment and recovery (Compose topology, backup, restore, drills; zone **Z6**) are placed at **3.7**, each with **Gate 4 for exposure**. This satisfies **D-22** for 3.2–3.7. The final AD-1 is an unwritten wave-4 deliverable and is **not** a D-22 condition; revising `PHASE3_AD1_COMPONENT_VIEW.md` **v0.5 stays prohibited** |
| `docs/PHASE3_AD12_SYNTHETIC_HARNESS.md` — **Part A and Part B approved**; **§3.3 load modes DEFERRED** | §7's test hooks and the fault-injection harness. **§3.3's load modes are the one input 3.7-S needs and does not have** — see §6 blocker **B-1** and decision **Q-2** |
| `docs/PHASE3_AD13_TEST_STRATEGY.md` — approved as a document | The per-gate evidence templates. **Gate 4's** templates are for 3.7-**L**, not for 3.7-S |
| `docs/PHASE3_SCOPE.md` v1.8 §7.1 (3.7 row), §12's chain, `docs/PHASE3_D26_SOLO_GOVERNANCE.md`, `docs/PHASE3_T7_EXCEPTION.md` | Scope, governance and the protected-path / CI-trigger exceptions already granted for this branch |
| `docs/PHASE3_35S_EXIT.md` | **E-3 is CLOSED**: **T6 is instrumented** behind the harness-only `VITE_T6_PROBE`, so §3.1, §3.2 and §3.4 are measurable. The measured figures there are **single-host, no competing load — not production numbers** |

### 1.1 What is already true, and must not be re-derived

- **E-3 / gap 1a is closed.** T6 exists; 3.7-S measures *under load*, it does not build the probe.
- **AD8-Q4 and Q8 are moot under AD2-D3's lower envelope.** **No AD-8 revision, re-approval or
  budget re-measurement is required before the load tests**, and **AD-2's approval is NOT a 3.7-S
  prerequisite**. §6.2.1's reconciliation rule is already satisfied on the dimensions that differed.
- **3.2 is content-ready on the P-3 narrowing and has NOT exited.** 3.7 depends on 3.2's **content
  readiness, not its formal exit** (scope §12) — conflating them "creates a false deadlock".
- **The private environment needs no gate** (scope §5, Gate 4 row). Monitoring, tracing, alerts,
  breakers, degradation, orchestration, backup, recovery drills and load tests inside it are
  ungated; **publishing a port beyond host loopback is Gate 4**.

---

## 2. Scope — six slices, each off by default

Every slice is additive, synthetic-only, and **off in a default build**. Each lands with its tests
and its own evidence note; none changes a D-24 default, a Phase 2 contract response, an engine
request or a routing result.

| Slice | Deliverable | Covers | Flag |
|---|---|---|---|
| **S1 — observability (C-16)** | AD-8 **§7.1**'s metric catalogue as real instruments with bounded labels; **§7.2**'s prohibitions enforced by a surface scan; **§7.4** structured JSON logs and one trace per event keyed by `event_id`, with the routing request id kept **separate**; a metrics surface on **host loopback only**, and readiness/liveness extended for the observation path | **N-8**; AD-9 §3.6; criterion 5's *monitoring* half, private environment only | `OBSERVABILITY` off by default |
| **S2 — load and soak (criterion 9)** | A synthetic load driver and a soak run that drives AD-8 **§6.2**: **20 events/s sustained** over **≥ 300 s with ≥ 500 events**, a **100 events/s burst for 10 s**, ≤ 500 subjects, a 65,536-byte payload at the boundary, and **§6.3**'s connection storm and slow-client cases | **N-1, N-2, N-3, N-7, N-13, N-14**, and **§6.2.1**'s escalation; closes **E-4** and **E-9**; **this is what official exit criterion 9 requires** | depends on **Q-2** |
| **S3 — resilience and degradation (AD-9)** | AD-5 §7.4 breaker states surfaced as `observation_breaker_state`; AD-9 §3.1–§3.3 fresh/stale/unavailable transitions and last-known-value withdrawal exercised at their boundaries with fake clocks; AD-9 §4.2's **no silent policy substitution** asserted; AD-8 **§8.2** graceful shutdown measured **under full load**, exit code 0 | **N-4, N-5, N-6, N-16**, **R-6**; AD-6 **T-1** non-interference throughout | reuses the A-4 fault harness |
| **S4 — backup, restore and drills (C-17)** | A backup and restore procedure for the Phase 2 + observation database, and drills **R-1 … R-5** and **R-7** run and recorded | **N-10**; criterion 5's *deployment and recovery* half, private environment only | depends on **Q-5** |
| **S5 — OIDC security verification** | The **3.6-S L-4** gap closed: the three `/api/rt/v1/review/*` routes exercised end to end on the **OIDC session-cookie** path with the backend on `cbdc_app`, including the reviewer role check, the refusal of the `reviewer` role at intake (**D-2**) and the atomic case (a) write (**D-6** option (i)); plus the existing `phase3-oidc-smoke` extended over the context-claims and route-status paths | **L-4**; criterion 5's *security and auditing* half, private environment only | depends on **Q-6** |
| **S6 — TLS and HSTS at the edge** | **Only if Q-3 authorizes it**: TLS terminated at the Nginx edge on one host with a locally generated certificate, HSTS added, and the `Secure` cookie attribute enabled on that origin | **AD10-D8**, **E-7** | **excluded unless Q-3 says otherwise** |

### 2.1 Where this lands in the code

`services/web/nginx.conf.template` is `listen 80;` with no `Strict-Transport-Security` and no TLS
today, which is why **E-7** reads "absent; the stack is plain HTTP on loopback" and why **S6 needs
its own decision**. No `/metrics` surface and no metric instrument exists anywhere in
`services/backend/src` or `services/ingestion`, so **S1 is new code, not a rewiring**. The drill and
fault machinery of `infra/testing/a4_demo` and `infra/scripts` is reused rather than duplicated.

---

## 3. Acceptance criteria for a 3.7-S exit

A 3.7-S exit record would have to show every one of these, each with its window, sample size, event
rate, host and commit, as AD-8 §9's reporting rules require.

| # | Criterion |
|---|---|
| **A-1** | AD-8 **§7.1**'s metrics all exist with bounded cardinality, and **§7.2**'s prohibitions hold under a surface scan: no payload value, credential, token, user identifier beyond the opaque reference, or provider name (**N-8**) |
| **A-2** | **§7.3**'s alerts fire on their conditions and do **not** fire on the excluded states, by synthetic fault injection (**N-9**); **G-1** and **G-2**'s defect counters (`observation_unaccounted_total`, `stream_newest_dropped_total`) stay **zero** (**N-13**, **N-14**) |
| **A-3** | **Official exit criterion 9 is MET**: the §3.1 p50/p95/p99 and hard ceiling are met at **20/s** over a **≥ 300 s** soak with **≥ 500 events** (**N-1**), the §3.2 segment budgets are met and a breach is attributable (**N-2**), and §3.1 holds during a **100/s, 10 s burst** and recovers within 10 s of its end (**N-3**) |
| **A-4** | **§6.3**'s concurrency limits hold under a connection storm and a slow client, with **no eviction of an existing stream and no leak** (**N-7**) |
| **A-5** | **§3.4**'s reconnect p95 is met **from each recoverable cause** with the excluded states not counted (**N-4**) — this is what **3.5-S's "N-4 only partly met"** leaves open |
| **A-6** | Drills **R-1 … R-5** and **R-7** pass and are recorded, and **R-6** graceful shutdown holds **under full load** with exit code **0** (**N-10**) |
| **A-7** | **AD-6 T-1 routing non-interference** holds throughout every test above: the same `decision_id` and identical engine responses before and after each (**N-11**) |
| **A-8** | **N-12**: no provider data in any fixture — every load and fault input is synthetic or hand-written (**D-17**) |
| **A-9** | **L-4 is closed**: the review routes verified on the OIDC session-cookie path, with the privilege split, the Nginx route, the role check, the **D-2** refusal and the **D-6** atomic write all exercised |
| **A-10** | A full **Compose overlay run with every 3.4-S / 3.5-S / 3.6-S feature on at once** — which **3.4-S L-7 records as never done** — on host loopback only |
| **A-11** | CI green on the branch: `tests`, `phase2-docker`, `phase3-oidc-smoke`, `phase3-observations` and whatever S2 adds, with no skipped mandatory job |

**A-3 and A-6 are the two that matter.** Criterion 9 has been UNMET at every milestone so far, and
no drill has ever been run.

---

## 4. Exclusions — what 3.7-S does NOT do

| # | Exclusion |
|---|---|
| **X-1** | **No exposed pilot, and no official exit criterion 5.** Nothing is published beyond host loopback, no host is chosen, no DNS name exists. Criterion 5 for the exposed pilot and **3.2's formal exit** are **3.7-L** behind **Gate 4** |
| **X-2** | **No real provider, site, credential, egress, DNS, socket or network fault.** The live-transport set — TLS handshake failure, DNS failure, socket reset, redirect following, **A-9 T-5** egress — stays outstanding. Faults stay **in-process and simulated** |
| **X-3** | **No knowledge write by any route. Gate 2 stays CLOSED.** ScrapeGraphAI and **C-13** stay unapproved |
| **X-4** | **No privilege-level provenance separation** (**AD11-D5**, **E-12**, **E-13**), **no `cbdc_obs_writer`**, **no definer function** (**AD10-D14 / AD11-D10 option (c)**, **E-5**, the approved *future* design), **no append-only triggers** and **no new schema**. Part A's role subset stays the only database enforcement |
| **X-5** | **No retention enforcement** (**L-3**, **D-5**): no deletion job, no deletion privilege, no `cbdc_retention` grant |
| **X-6** | **`manual` observations stay DISABLED** (D-26); no `manual` source is registered and **`confirmed: false` stays unimplemented** (**E-14**) |
| **X-7** | **No `ppoProjected` enablement, no OpenAPI promotion out of DRAFT, no fifth FX pair** — the channel carries **exactly four pairs in a fixed order**, and AD-8 §6.2's 500-subject figure is a **store bound, not a browser contract** (§6.2.1a) |
| **X-8** | **No reward, environment, PPO, Stage 1D–1F or Phase 1 change of any kind** |
| **X-9** | **No `main` merge, no PR, no deployment.** Work stays on `feature/phase3-target-b` |
| **X-10** | **No alert delivery to a pager, e-mail, webhook or external service.** Alerts are **rule definitions plus their tests**; wiring one outbound would be an egress change (**Q-4**) |
| **X-11** | **No `AD-2 L-1` producer-buffer exhaustion evidence** (**E-6**): it is a count-and-byte bound, not a time bound, and an injected clock cannot shorten it |
| **X-12** | **No revision of `PHASE3_AD1_COMPONENT_VIEW.md` v0.5** — it would suspend the D-24 authorization |

---

## 5. Implementation prerequisites — what must hold **before any code**

Kept deliberately separate from §3's exit requirements: a prerequisite gates the **start**, an
acceptance criterion gates the **exit**.

| # | Prerequisite | State |
|---|---|---|
| **P-1** | 3.2 **content readiness** (not its formal exit) | **MET** on P-3 |
| **P-2** | **AD-8** approved as a document | **MET**, 3 Dec 2026 |
| **P-3** | **AD-11** approved as a document, Part A preserved | **MET**, 3 Dec 2026 |
| **P-4** | An **approved AD-1 component view** placing **C-16** and **C-17** (**D-22**) | **MET**: AD-1 Part 2 **v0.7**, §2.2 and §8, covering 3.2–3.7 |
| **P-5** | **3.4-S REACHED** (the pipeline 3.7 operates) and **3.5-S**, **3.6-S** REACHED | **MET**, 3–4 Dec 2026 |
| **P-6** | **T6 instrumentation exists** (**E-3**) — a latency criterion cannot be measured without it | **MET** in 3.5-S |
| **P-7** | **AD-12 §3.3's load modes approved for 3.7's content** | **NOT MET.** DEFERRED under D-5. **See blocker B-1 and decision Q-2** |
| **P-8** | **A bounded owner authorization with scope, exclusions and acceptance criteria recorded before any code** | **NOT MET.** This document, once §7's decisions are answered and it is granted |
| **P-9** | No gate is needed for the private-environment half (scope §5) | **MET**, and **Gate 4 stays CLOSED** for everything in **X-1** |

**So seven of nine prerequisites are already met. Two are outstanding: P-7 and P-8 — one deferral
to lift and this authorization to grant.**

---

## 6. Genuine blockers — and what is *not* one

**Blockers that bite 3.7-S:**

| # | Blocker | Effect |
|---|---|---|
| **B-1** | **AD-12 §3.3's load modes are DEFERRED.** The harness has no approved way to drive 20/s sustained or a 100/s burst; the measured rate today is about **2 events/s**, the generator's configured rate | **S2 cannot start**, so **criterion 9 cannot be met**. Lifting it is **Q-2** |
| **B-2** | **A backup needs a role that can read everything.** `cbdc_app`'s grants are deliberately narrow and the append-only tables have **no DELETE**; a `pg_dump`-class backup role is a **privilege change**, which no approval covers | **R-5 / S4 cannot start** without **Q-5** |
| **B-3** | **The OIDC reviewer path needs a realm change.** The Keycloak realm import has no `reviewer` role or group, so the session-cookie review path cannot be driven at all | **S5 cannot start** without **Q-6** |

**Blockers that bite 3.7-L only, and are genuinely unresolvable under D-26:**

| # | Blocker |
|---|---|
| **B-4** | **E-8, an external security review** — Gate 4's condition. **D-26 §1.1: solo approval cannot substitute.** This is why **criterion 5 for the exposed pilot and 3.2's formal exit are out of scope**, not deferred by preference |
| **B-5** | **E-1, independent human review** of eight approved documents — not satisfiable under D-26 and **not claimed** |

**Not blockers, stated so they are not treated as such:**

- **AD-2's approval.** **AD2-D3 took the lower AD-8 §6.2 envelope**, so AD8-Q4 and Q8 are **moot**
  and no AD-8 re-measurement is owed. 3.7-S measures against **AD-8 §6.2** and cites nothing else.
- **3.2's formal exit** — scope §12's false-deadlock clause.
- **The final AD-1** — a wave-4 deliverable, not a D-22 condition.
- **E-2 (B-4, inference egress)**, **E-6**, **E-12**, **E-13**, **E-5**, **E-14** — all out of scope
  (**X-2**, **X-4**, **X-5**, **X-6**, **X-11**) and none is a prerequisite for anything in §2.
- **The P-10 independent reviews** — unresolved under D-26, out of scope.

---

## 7. Decisions required from the owner before any code

| # | Decision | Recommendation |
|---|---|---|
| **Q-1** | **Grant the bounded 3.7-S scope** of §2 (slices **S1, S3** unconditionally; **S2, S4, S5** subject to Q-2, Q-5, Q-6; **S6** only on Q-3), with §3's acceptance criteria, §4's exclusions and §5's prerequisites as the record | **Grant**, and **sequence S1 → S3 → S2 → S4 → S5**: S2's numbers are meaningless without S1's instruments, and S4's drills reuse S3's fault harness |
| **Q-2** | **Lift AD-12 §3.3's load-mode deferral for 3.7-S only** — a synthetic load mode driving **20/s sustained** and a **100/s, 10 s burst**, off by default, with every fixture synthetic (**N-12**) | **Lift, bounded to 3.7-S.** Without it **criterion 9 stays permanently UNMET** — it is the single highest-value decision here |
| **Q-3** | **TLS and HSTS (AD10-D8, E-7): now in the private environment with a local certificate, or deferred to 3.7-L behind Gate 4?** Doing it now would let Keycloak's `Secure` cookies and HSTS be exercised before exposure; it also adds a certificate, a second listener and a `Secure` attribute that would break plain-HTTP loopback use | **Defer S6 to 3.7-L.** E-7 is a *precondition for non-loopback use*, and 3.7-S publishes nothing; a self-signed loopback certificate would produce evidence that a real edge would not reproduce. If you want it now, grant it as its own slice with its own record |
| **Q-4** | **Alert delivery.** Do alerts stay **rule definitions plus tests** (**X-10**), or may one outbound channel be wired? | **Rule definitions plus tests only.** An outbound channel is egress, there is no second responder under D-26, and **N-9** is satisfiable without delivery |
| **Q-5** | **Backup role (B-2).** Authorize a **read-only backup role** for `pg_dump`, or restrict **R-5** to a volume-level snapshot and restore performed as the superuser outside the application roles? | **Volume-level snapshot and restore**, performed outside the application roles. It satisfies R-5's "loss is bounded and **reported, not hidden**" without creating a role that can read every table — and it creates **no privilege change at all** |
| **Q-6** | **Keycloak realm (B-3).** Authorize adding a **`reviewer` role and one test subject** to the realm import, for the private environment only? | **Authorize.** It is the only way to close **L-4**, which the owner already recorded as a 3.7 obligation on scope §7.1's 3.7 row |
| **Q-7** | **Observability topology.** In-process metrics on a loopback-only path, or a **new Compose overlay with Prometheus and Grafana images**? AD-1 §2.2's Z6 "operations overlay" is **Proposed**, not approved, and new images are new supply chain | **In-process, loopback-only, off by default.** Every §9 criterion is a recorded percentile with its window and sample size; none needs a dashboard, and a scraper would add two images for no evidence |
| **Q-8** | **CI.** May **S2's load and soak job** be added to this branch's workflows, given its runtime? (The **T7 exception** already covers the branch triggers for `tests.yml` and `phase2-docker.yml`.) | **Add it as its own workflow**, not inside `tests`, so a long soak cannot slow the ordinary suite. Note that **E-11** — the other workflows' `push` restrictions — stays open and untouched |
| **Q-9** | **Retention (L-3) and the AD-10 catalogue gap (3.6-S L-8).** Confirm both stay **out of 3.7-S**: retention needs `cbdc_retention` privileges (E-12), and AD-10's §6 Events row should absorb the three case (a) action values **when AD-10 is next revised**, not here | **Confirm both out of scope** |

---

### 7.1 The owner's decisions, 4 December 2026

| # | Decision as granted | Effect on §2 |
|---|---|---|
| **Q-1** | **Approved**, in the order **S1 → S3 → S2 → S4 → S5** | S6 is excluded; the other five slices are authorized, each off by default |
| **Q-2** | **Granted**: synthetic **20/s sustained** and **100/s burst** load modes are authorized | Lifts **P-7** and **B-1** for 3.7-S only. AD-12 §3.3 stays deferred for every other milestone |
| **Q-3** | **Deferred**: TLS and HSTS are 3.7-L work | **S6 is not implemented.** **E-7** and **M-7** stay open, and the stack stays plain HTTP on host loopback |
| **Q-4** | **Alert rules are tested without outbound delivery** | **X-10** holds as written: rule definitions plus their tests, no pager, e-mail, webhook or external service |
| **Q-5** | **PostgreSQL-consistent backup and restore**, **not** a live volume copy | **S4** uses the database's own consistent dump and restore, run as the **superuser inside the database container**, outside the application roles. **No application-role privilege changes**, so **B-2** is answered without the `pg_dump`-class role the blocker described: `cbdc_app`'s grants, the append-only tables and **AD-11 Part A** are untouched |
| **Q-6** | **Granted**: an **OIDC test user mapped to the application's `reviewer` role under R8**, with **no IdP-driven role authorization** | **S5** proceeds. The realm gains a test subject only; the role comes from the seeded `User` record the subject maps to (**D-27 R8** — login never creates a user), so a claim in a token never grants a role |
| **Q-7** | **Loopback-only observability** | **S1** is in-process instruments on a loopback-only listener. No Prometheus or Grafana image, no new Compose service, no scraper |
| **Q-8** | A **separate, manually triggered load-test CI workflow**, **required before a 3.7-S exit** | **S2**'s job is its own `workflow_dispatch` workflow, not part of `tests`. **E-11** stays open and untouched |
| **Q-9** | **Confirmed out of scope**: retention (**L-3**) and the AD-10 catalogue gap (3.6-S **L-8**) | **X-5** holds; the AD-10 §6 Events row absorbs the case (a) actions when AD-10 is next revised, not here |

**What the grant does not move.** No gate: all four stay **CLOSED**. No D-24 default: the generator
and `GET /v1/latest` stay the service default, and every flag this milestone adds is off in a
default build. No privilege or schema change: Q-5 explicitly avoids one. No exposure: nothing is
published beyond host loopback, and **official exit criterion 5 for the exposed pilot stays 3.7-L**.

---

## 8. Non-claims — part of what is proposed

- **No gate passes.** All four capability gates stay **CLOSED**, and a 3.7-S exit would be a
  **milestone exit, not a gate**.
- **Official exit criterion 5 is NOT claimed.** Its exposed-pilot half is **3.7-L** behind Gate 4
  (**X-1**, **B-4**).
- **No measurement here is a production number.** Everything is a single host with no competing
  load, as 3.5-S's exit already states, and a **T1→T6 figure is a measurement, never a bound**, and
  is never merged with a composed lower bound.
- **No real network fault is exercised** and the live-transport set stays outstanding (**X-2**).
- **A waiver is never independent confirmation**, and under **D-26** every approval here is solo and
  unconfirmed.
- **Nothing is reachable beyond host loopback**; no PR, `main` merge or deployment exists.

---

## 9. Limitations that 3.7-S would carry even if every criterion passed

| # | Limitation |
|---|---|
| **M-1** | **Synthetic-only.** Real observed data must not be admitted on any of these paths (3.4-S **L-1**, 3.6-S **L-1**) |
| **M-2** | **Provenance separation stays by query and CHECK constraint, not by privilege** (3.4-S **L-5**, 3.6-S **L-2**, **AD11-D5**, **E-12**) |
| **M-3** | **Delivery stays at-least-once with an idempotent effect, never exactly-once**, and a full spool **refuses** new events and counts that **pre-acceptance** loss (3.4-S **S-2**, **L-1 … L-7**) |
| **M-4** | **Retention unenforced** (**L-3**); **`confirmed: false` unimplemented** (**E-14**); the **second-reviewer rule** and the **quarantined-FX release workflow** stay `[OPEN]` (3.6-S **L-5**) |
| **M-5** | **The definer function stays the approved future design**, unimplemented (**E-5**, **E-12**, **AD10-D14 / AD11-D10 option (c)**) |
| **M-6** | **The intake does not recompute `payload_sha256`** (3.6-S **L-6**), and a **deactivated reviewer cannot be re-enrolled** (3.6-S **L-7**) |
| **M-7** | **Encryption in transit remains absent** unless **Q-3** authorizes S6 (**AD10-D8**, **E-7**, **B-4**) |
| **M-8** | **No independent review of anything**, under **D-26** (**E-1**, **E-8**, the **P-10** reviews) |

---

## 10. What a grant would and would not start

**Would start:** the slices Q-1 grants, in the order it sets, on `feature/phase3-target-b`, each
off by default, each with its tests and evidence note, inside the private environment.

**Would not start:** milestone **3.7-L**, **3.6-L**, **3.5-L**, **3.4-L**, **3.3-L**, any gate, any
exposure, any provider, any knowledge write, any privilege or schema change beyond what a granted
decision names explicitly, any Phase 1 change, and any `main` merge or deployment.
