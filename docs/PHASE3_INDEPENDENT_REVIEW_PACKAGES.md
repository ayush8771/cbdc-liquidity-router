# Independent Review Packages

**Status: `[REVIEW PACKAGES. These are briefs for a reviewer who is not the
project owner. Nothing here approves, reviews, waives or self-certifies
anything.]` v1.1, 8 December 2026.**
Repository state: **`origin/main` = `5e243ac`**.

**Written for a technical reviewer joining this project cold.** You are not
expected to have read the ~106 documents under `docs/`. Each package below tells
you what to review, where the evidence is, what the project already admits is
wrong or unproven, and what your sign-off would and would not mean.

---

## PR #50 review round, 9 December 2026

Dev B, Dev C and Dev D submitted change requests on earlier heads. Their findings are evidence for this review round. D-20 remains unsatisfied for historical decisions made without prior independent review. A subsequent review cannot change that sequence. Reviewers must disclose prior authorship for E-1 and any other independence requirement.

D-F7 records the owner's normative candidates. Formal Dev A/B/C approval, Phase 2 M0 and the explicit T-7 protected-path disposition remain separate. Gate 1 stays decided-closed and D-19 remains outstanding for any future reopening. The opt-in isolation and disposable retention evidence leave E-2, N-8 and Gate 4 open.

## 0. The governing constraint, stated plainly

The project has been developed and approved by **one person**. Two recorded
decisions make this explicit:

> **D-20 (second-reviewer rule).** When the accountable approver is also the
> lead of the work under review, at least one other team member reviews it
> before the decision.

> **D-26 (solo development mode).** The project owner is the sole reviewer and
> approver; **D-20's second-reviewer rule is not satisfiable and is not
> claimed**. Documents approved this way state that **no independent human
> review** exists.

**D-26 §1.1** adds the limit that matters most: **solo approval cannot
substitute for an external security review.**

So every gate decision, milestone exit and architecture record in this project
is **self-approved and says so**. That is a disclosed condition, not a hidden
one. The purpose of these packages is to let a second person close the specific
items that cannot be closed any other way.

**Five of six packages below block nothing technical — they upgrade the standing
of work already done. Package 1 blocks deployment outright.**

---

## 1. Package R-1 — E-8, external security review *(blocks deployment)*

### What you are being asked to do

Review the security posture of a **private, loopback-only research pilot** that
wants authorization to be exposed beyond the private development environment —
to shared staging, a LAN, a tunnel or a public URL. That exposure is gated
(**Gate 4**, decisions **D-6** and **D-16**), and the gate requires your review.
**Nothing is currently exposed.**

### Scope of work

| # | Area | Where to look |
|---|---|---|
| 1 | **Authentication and session handling.** OIDC via Keycloak; cookie flags; dev-auth retention | `services/backend/src/auth/`, `infra/compose.oidc.yaml`, `docs/PHASE3_37L_EXIT.md` §on cookies |
| 2 | **Transport.** The TLS front, HSTS, header set, CSP, the scheme-forwarding `map` | `services/web/tls.conf.template`, `nginx.conf.template`, `infra/compose.tls.yaml`, `e2e/p3_tls.py` |
| 3 | **Database privilege model.** Four roles, two provenance views, column-scoped grants, append-only-by-privilege tables | `infra/db/db-roles.sql`, `services/backend/scripts/verify-db-roles.mjs`, `docs/PHASE3_37S_HANDOFF_GRANT.md`, `docs/PHASE3_34L_REPLAY_GRANT_PROPOSAL.md` |
| 4 | **Egress confinement.** `internal: true` network with no gateway; a CONNECT-only proxy admitting one host on 443 | `infra/ecb_fetch/egress_proxy.py`, `egress_check.py`, `docs/PHASE3_37L_PROGRESS.md` §S3 |
| 5 | **Rate limiting and request guards.** Per-IP `limit_req` zones, per-user limits, CSP enforcement | `services/web/nginx.conf.template`, `infra/scripts/run_rate_checks.py` |
| 6 | **The observability surface.** `/metrics` behind `OBSERVABILITY_TOKEN`; `/ready` open | `services/backend/src/` observability routes |
| 7 | **The review and knowledge-write path.** Reviewer role, self-review refusal, append-only audit, atomic security events | `services/backend/src/review/` |
| 8 | **Recovery.** Backup, restore, the privilege re-application step, drills R-1 to R-7 | `infra/scripts/db_backup.py`, `restore_privileges_check.py`, `e2e/p3_drills.py`, `docs/PHASE3_AD8_BUDGETS.md` §8.3 |

### Added 8 December 2026 — four areas changed since this package was written

Recorded in `PHASE3_OPTION_B_FINALIZATION_ROUND2.md`. All four are
**self-certified developer-machine evidence**; please verify rather than accept.

| Area | What changed | What to check |
|---|---|---|
| **2. Transport** | The HSTS directive is now `max-age` **plus** `WEB_HSTS_EXTRA`, and `services/web/15-cbdc-hsts-policy.sh` in the image entrypoint **refuses to start** the web container when a non-loopback `WEB_HSTS_ORIGIN` is paired with a weaker-than-deployment policy (`https`, `max-age ≥ 31536000`, `includeSubDomains`) | Whether the thresholds are right, whether `preload` should be required (it is deliberately not), and whether the loopback allow-list in that script can be fooled |
| **4. Egress confinement** | **The inference side of B-4 was tested for the first time** (**T-13**). `infra/compose.engine-isolation.yaml` puts the engine on an `internal` network with an isolated gateway, the backend the only bridge, plus `read_only`, `cap_drop: ALL`, `no-new-privileges`. `e2e/p3_inference_egress.py` ran the shipped probe inside the real container: **21/21, `RESULT: OK`** | That the positive controls really prove reachability; that the overlay is **off by default** (so the default stack is NOT isolated); and that **AD-10 §3.6 stage 4 has not happened**, so `E-2` is still open. Note that **two attempted mutations of the overlay did not yield a clean negative** — see §5 of the round-2 record |
| **6. The observability surface** | `/metrics` and `/ready` now answer **404 at the origin** (nginx, not proxied), verified live in the pinned image and mutation-checked. `/ready` stays open on the backend's own loopback listener, deliberately | Whether refusing at the origin plus a loopback-only listener is the posture you want, and **G4-D** |
| **8. Recovery** | `db_backup.py restore` now **refuses to report success** when `cbdc_app` exists with no table privilege, printing R-5's remaining steps. `--no-privileges` is unchanged on both ends; nothing re-applies the roles | That the three verdicts (`present`, `lost`, `absent`) cannot mask a real loss — in particular that `absent` is safe on a deployment where the roles *should* exist |

### What the project already tells you is weak — please verify rather than discover

- **HSTS `max-age=60` privately**, no `includeSubDomains`, no `preload` — deliberately short because `127.0.0.1` is shared with other local projects (**BL-7**). **This is wrong for any real deployment**; since 8 December 2026 a non-loopback origin cannot start the container without a deployment-grade policy, but **the value itself is still the deployer's to choose**.
- **`/ready` is unauthenticated** by design, so a token can never block a restart.
- **The TLS hop collapses the per-IP `limit_req` zones into one bucket.** It was already a weak shared bucket; the backend's per-user limit is the real control.
- **`auth_failure` appears in no code path**, and `boundary` is the backend's own class, not the one AD-5 §7.1 defines. **AD-10's event catalogue does not match the emitted set.**
- **The `Secure` cookie fix is asserted in the rendered in-container configuration**, and separately proven end to end on a real Keycloak login (10/10) — but **no browser was involved** in the latter (**L-15**).
- **`gen_tls_cert.sh` needs OpenSSL ≥ 3.5**, and **none of the TLS, live-fault, egress or restore checks runs in CI** — every figure is developer-machine evidence (**L-12**, **L-13**).
- **Dev authentication is retained** for isolated Phase 2 and D-24 regression tests (decision **P-3**); the code is not deleted, and the in-process harness default remains.
- **A role CAN delete security events, and the summaries used to deny it.** `db-roles.sql:293` grants `cbdc_retention` `SELECT, DELETE` on **`Session`** and **`SecurityEvent`**; `cbdc_app` holds `DELETE` on **`Session`** (AD-10 §5.6, deliberately). Measured live on 8 December 2026, after a dozen records had said *"`cbdc_retention` is granted nothing"*. **Owner decision R-5 (option A) KEEPS both, for private use.** No long-running service receives that credential — only the one-shot role applier, which must set the password — so there is no path from a request today. **Please form your own view on whether `SecurityEvent` should be deletable by any role at all on an exposed pilot.** `PHASE3_RETENTION_POLICY.md` §1.1.
- **GOV.UK dashboard display is BLOCKED** under **L-G1′** and this round does not lift it; **L-G8 is CLOSED** on the archived licence PDFs, so the attribution wording is retrieved and recorded, and the open question is the provenance of an owner-supplied artefact.
- **Retention is unenforced** everywhere, by decision **D-5**. The position, a per-table schedule and the exact undecided decisions are in `PHASE3_RETENTION_POLICY.md`; **R-1 (periods), R-2 (deletion authority) and R-3 (any privilege) are UNDECIDED**, and **no role holds `DELETE` or `TRUNCATE` on anything**.
- **Privilege-level provenance isolation (AD11-D5) is live for `ObservationEvent` only.** Elsewhere synthetic and observed data are separated **by query and a CHECK constraint, not by privilege**. The project's own rule is that **real observed data must not be admitted** on those paths.

### Security defects this project found in its own work — context for how much to trust the rest

Three were found by a six-pass self-review of 3.7-L and fixed before any figure
was recorded. They are the best available indication of both the failure modes
and the review culture:

1. **A session cookie minted over TLS carried no `Secure`**, because every proxied location on the inner server overwrote the TLS front's `X-Forwarded-Proto` with its own `$scheme` (`http` on container loopback). Cookies ignore port, so the still-published plaintext listener would have received it in clear text.
2. **`egress_proxy.py` bound `0.0.0.0`** when run as a host process, putting a CONNECT proxy on the LAN for the duration of a check. It relayed nothing — its allowlist cannot resolve — but "nothing is exposed" was false as written.
3. **A truncated HTTPS response was accepted as a value.** `EcbHttpsTransport._read` treated only an *error* on `recv` as a reset, so a connection dying mid-body returned a complete 200 with a short body — a prefix that parsed as one CSV row.

**Five further checks printed PASS while proving nothing** and were rewritten
(a certificate test that proved one thing three times; a reset test that never
reset; a mount assertion that was a literal `True`; an alert driven by a stub;
a permanence rule that would have paged for self-healing faults).

### What your sign-off would mean, and what it would not

**Would:** satisfy **E-8**, unblocking the **Gate 4** decision, which unblocks
**official exit criterion 5's exposed half**, which unblocks an authorized
deployment.

**Would not:** endorse the research findings, the Phase 1 model, the data (all
synthetic, ending 2025-09-30), or any claim about routing quality. It would not
make the pilot production-ready in any sense beyond the one Gate 4 names.

### Deliverable requested

A written review naming, at minimum: findings by severity; whether the proposed
exposure surface is acceptable and under what conditions; and any condition you
require as a precondition of exposure. Your review becomes an evidence item in
the Gate 4 decision record (AD-13 §3.1 template).

---

## 2. Package R-2 — D-20, second-reviewer coverage of existing grants *(upgrades standing; blocks nothing)*

### What you are being asked to do

Every grant below was decided by the owner alone, and each says so. **None is
being reopened.** You are asked to review whether the recorded evidence supports
the recorded conclusion — a retrospective second opinion.

| Grant | Record | The specific question |
|---|---|---|
| **Gate 2** (knowledge-layer writes) | `PHASE1_GATE2_DECISION_RECORD.md` v1.3 | Do scope §5's four evidence items hold, given that **C-3.5 is PARTLY MET**, **C-3.2/3.3/3.4 failed when first measured**, both evaluation sets are **spent**, and **Cognee loses to the deterministic floor and never abstains**? |
| **Gate 3** (ECB provider) | `PHASE3_GATE3_APPROVAL.md` v1.0 | Are the two waivers **W-A** and **W-B** and the binding conditions **L-C1 to L-C5** adequate, given the **unresolved third-party licensing residual** (L-C5, N-10)? |
| **Gate 3** (GOV.UK — a **second** approval, 6 December 2026) | `PHASE3_GATE3_GOVUK_DECISION_PACK.md` v1.2 | Is approval sound given that GOV.UK calls this an **unsupported API that may change without notice**, and that **D-1** was resolved, and **L-G8 CLOSED**, on the **archived official licence PDFs** (`docs/phase3-evidence/d1_ogl/`, supplied by the owner 7 December 2026 and quoted verbatim in `PHASE3_36L_D1_LICENSING_EVIDENCE.md` v1.1) — so the question for you is whether an owner-supplied PDF, rather than a retrieval by the project's own tooling, is adequate provenance, not whether the wording is unverified — the resolution (**L-G1′**) releasing the payload to an authenticated reviewer while **keeping dashboard display BLOCKED**? |
| **3.6-L** (full knowledge write) | `PHASE3_36L_ACCEPTANCE_AND_APPROVAL.md` v3.0 | Does **one** historical GOV.UK fact, written in a **disposable** database since torn down, with the durable record being a committed evidence JSON, satisfy *"reviewed, cited updates carrying source, timestamp, confidence and validation status"*? |
| **3.7-L** (private live transport) | `PHASE3_37L_EXIT.md` v1.1 | Is **BL-5** — three alert windows that no test can cover — acceptable as a limitation rather than a gap? |
| **3.4-L** (observed replay) | `PHASE3_34L_EXIT.md` v1.1 | Is **same-family cursor interference** acceptable, accepted rather than closed, with row-level security unauthorized? |

### Where to start

`docs/PHASE3_FINALIZATION_PLAN.md` §1 for the reconciled state, then each
record's own limitations section. **Every record states its own non-claims; read
those first — they are where the project is most candid.**

### One conflict you should resolve or flag

Three documents on `main` disagree about whether **Gate 2 is APPROVED or
CLOSED** (`PHASE3_FINALIZATION_PLAN.md` §1.3). This matters because a knowledge
write is a Gate 2 capability and one was performed. An independent reading of
which document governs would be valuable.

---

## 3. Package R-3 — E-1, independent review of the architecture records *(upgrades standing)*

**Eight approved documents have had no independent review:**

`AD-2` (metrics and event contract), `AD-3` (handoff and spool),
`AD-4 Part 2` (adapters and generators), `AD-7` (displayed context and claims),
`AD-9` (display states), `AD-10` (security architecture),
`AD-11` (database architecture and privileges), `AD-13` (gate evidence
templates).

They are approved **as documents** (3 December 2026, with policy decisions
**P-1 to P-11**), which explicitly authorized **no code, migration, privilege
change, role, schema, trigger, network change or deployment**.

**Known gaps inside them, already recorded:**

- **AD-10's event catalogue** does not list the case-(a) mutations its own §6 demands events for; `auth_failure` is emitted nowhere.
- **AD-10 §3.6 / B-4** — *inference has no route to the internet* — is **OPEN** (**E-2**); the waiver covers the D-24 slice only, `T-5` is ingestion-side only, and `T-13` has never been run.
- **AD-11's** separate schema, `cbdc_obs_writer`, the definer functions and the append-only triggers are **proposals only** (**E-12**); the only database controls in effect are Part A's subset plus the minimal grants since added.
- **AD-9** has no display state for *"closed, not failing"*, which the adapter has and reports (**N-5**).
- **AD-12 §6.2's** release of a quarantined `fx_rate` is **`[OPEN]`**.
- **AD-8 §6.2.1's** escalation path is untouched.
- **AD-6** is approved as a design decision and is **not enforced on either half** (**E-13**).

**Priority if you can only review some:** **AD-10** and **AD-11**, because they
describe the controls a deployment would rely on. **AD-13** next, because it
defines what a gate decision must contain — and Gate 4's pack will be written to
it.

---

## 4. Package R-4 — D-19, the Gate 1 technical review *(blocks Gate 1 only)*

### What you are being asked to do

Gate 1 governs enabling the experimental `ppo_projected` policy. The decision
pack `PHASE3_GATE1_APPROVAL.md` v1.0 is prepared; **`G1-A`, `G1-B` and `G1-C`
are all undecided.** **D-19** calls for two reviewers (recorded as Dev A and
Dev C) to review: **checkpoint identity, SHA-256 hash, registry entry and UI
wording**. `G1-8` records that **neither D-19 nor D-20 is satisfied**, and that
*"a mechanical check is not human review"*.

### The fact that should dominate your review

**`ppo_projected` completion is identical to the liquidity-aware waterfall's to
four decimal places, for every one of the six checkpoints, in every Stage 1F
scenario.** The inference-time capacity projection caps allocations at capacity,
so completion is determined by feasibility, not by the learned policy. The six
checkpoints differ only in reward, by **±0.007**, which is inside Stage 1F's
inconclusive range.

The pack recommends `seed42_entropy000`, SHA-256 `3502639c…c48f`, on the project
defaults and because it is the checkpoint the Stage 1F insensitivity diagnostic
was run on. Its better reward difference (+0.0073 against the waterfall) is
disclosed by the pack itself as **the weakest reason** and as **selection on an
already-examined evaluation set**.

### What the project admits about the underlying model

- **PPO is not shown to beat the waterfall on reward.** Projected PPO minus the waterfall is **+0.0017 [−0.013, +0.016]** at baseline: inconclusive, and inconclusive in five of six scenarios.
- **The trained policy is not liquidity-aware on its own.** Its share to the fee-cheapest venue stayed at **0.32–0.35** while that venue's liquidity fell tenfold. Without the projection it completes **15.6%** of transactions under a cheapest-venue outage, against **96.5%** with it.
- **The environment's reward accounting is flawed** under liquidity shortage, inflating the waterfall's and projected PPO's reward by up to **0.036** — larger than most of the policy differences.
- **Reward weights are λ = 1.0 placeholders**, and rankings change with them.
- **No independent out-of-time data exists.** All data ends 2025-09-30; the holdouts share the test period with overlapping 30-day history windows. Data, liquidity and congestion are **synthetic**.

### The honest recommendation this package carries

**Gate 1 can be left closed at no user-facing cost.** The pilot ships with
`cheapest_feasible` and `liquidity_aware_waterfall`; nothing measurable is lost,
and no claim about PPO is made. If you review and recommend against opening it,
that is a complete and useful outcome — **criterion 10 needs a Gate 1
*decision*, not a Gate 1 *pass*.**

---

## 5. Package R-5 — formal OpenAPI approval *(Phase 2's last M0 item)*

`contracts/openapi/app.v1.yaml` and `contracts/openapi/inference.v1.yaml` (both
**0.4.0**) are **DRAFT and not independently normative**.
`docs/PHASE2_API_CONTRACT.md` **v0.4 is authoritative**, and
`infra/scripts/check_contracts.py` enforces their agreement in CI — so drift is
already prevented mechanically. Approval is assigned to **Dev A, B and C**.

**What to check:** that each file matches contract v0.4, including §2.8's
float32 tolerance note (Σ `share_requested` may differ from 1 by ~2 × 10⁻⁷
relative, and `completion_ratio` may be **slightly above 1** — consumers must
not assume `≤ 1`), and the `ppoProjected` disabled semantics (**409
`POLICY_DISABLED`** for an analyst, **403** for a viewer, `skipped` in a
comparison).

**Known open items in this area:** the **response-size limit** on inference
responses is pending expected sizes; **`AuditLog` `action`/`outcome` values are
provisional**; **Q20** fixture-backed mock mode is deferred and
`INFERENCE_MODE=mock` returns 503 on every inference-backed route; **F1**, the
Phase 1 cost-baseline unit, is passed through unchanged.

**Added 8 December 2026 — the surface is now reconciled against the
implementation.** `docs/PHASE3_OPENAPI_APPROVAL.md` is the prepared approval
pack, and a new test (`infra/scripts/tests/test_openapi_implementation.py`)
compares `app.v1.yaml` against the backend's **own** route tables (`API_ROUTES`
and `AUTH_ROUTES` in `services/backend/src/app.ts`): the declared paths and
methods are **exactly** the registered ones, the Phase 3 `/api/rt/v1/*` surface
is absent by decision, and both documents carry 0.4.0. `check_contracts.py`
reports `89 fixtures, 2 OpenAPI documents: OK`. **No file under
`contracts/openapi/` was modified** — the reconciliation found nothing to fix.
That closes the one gap a fixture cannot catch: a route added without a
specification entry has no fixture either.

**This is the one package with an honest alternative to review**: decision
**D-F7(b)** would leave the files **DRAFT for the pilot** and disclose it in the
release notes, with contract v0.4 the sole normative definition. The round-2
record now recommends **(a)**, adoption by the owner with the D-26 disclosure,
on the strength of that reconciliation — **either way the decision is the
owner's and is UNDECIDED**, and your review would make it unnecessary.

---

## 6. Package R-6 — E-14, not requested

**`confirmed: false` on a waived manual observation** (AD10-D19, AD11-D9) is a
**design requirement only**; no code stores, surfaces or enforces it, and
**manual observations are disabled under D-26**. It cannot be implemented until
a `manual` source becomes registrable, which needs a second person to exist in
the first place. **It must not be described as implemented or in effect.**
Recorded here as permanently out of scope while the project is solo; no review
is sought.

---

## 7. Summary for the owner

| Package | Blocks | Needs |
|---|---|---|
| **R-1 (E-8)** | **Gate 4 → criterion 5 → deployment** | a security reviewer, external |
| **R-2 (D-20)** | nothing technical; the standing of every grant | any competent second reader |
| **R-3 (E-1)** | nothing technical; the architecture record | a reviewer, ideally for AD-10 and AD-11 first |
| **R-4 (D-19)** | **Gate 1** only — and Gate 1 can be left closed | two technical reviewers, or a recorded decision not to open it |
| **R-5** | Phase 2 **M0** | three reviewers, or **D-F7(b)** |
| **R-6** | nothing | nothing — out of scope while solo |

**R-1 is the only package on the critical path to a release.** Everything else
either upgrades standing or has an honest, recorded alternative.
