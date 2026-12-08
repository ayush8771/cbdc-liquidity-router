# Consolidated owner decisions for Option B

**Status: `[DECIDED. On 8 December 2026 the project owner recorded decisions on
all five items below, plus R-1 to R-4, B-4/E-2 and G4-B/C/D. §0 records each one
with its exact scope and its evidence. Gate 4 is NOT approved, no gated feature
is activated, nothing is exposed and nothing is deployed.]` v2.0,
8 December 2026.** Prepared against `origin/main` = `5e243ac`, decided against
**`cfc699e`**, on branch `release/option-b-finalization-2`.

---

## 0. The decisions as recorded, with their scope and evidence

**Every one was taken by the project owner alone under D-26. No independent
human review exists for any of them, and D-20 is NOT satisfied.** Where an item
required work, the evidence is named; where it remains open, it says so.

| # | Decision | Exact scope | Evidence / where recorded | Still open |
|---|---|---|---|---|
| **D-F9** | **Gate 1 DECIDED-CLOSED** | `G1-A` **declined**, `G1-B` and `G1-C` **moot**; PPO stays disabled; **future activation preserved through a fresh `G1-A` plus the separate `G1-C`** | `PHASE3_GATE1_APPROVAL.md` v1.1. Verified on the tree: `approved_checkpoints.json` is `{"approved": []}`, no checkpoint mounted, `enabled: false`, analyst `409 POLICY_DISABLED` | **D-19** would still have to be satisfied before any re-opening (**G1-8**) |
| **D-F7** | **OpenAPI = the owner's NORMATIVE CANDIDATES** | accepted **subject to all mandatory independent sign-offs**, which **have NOT occurred and are not claimed**; contract v0.4 still authoritative where they differ | `PHASE3_OPENAPI_APPROVAL.md` v1.1, `contracts/README.md`, `PHASE2_STATUS.md`. `check_contracts.py` `89 fixtures, 2 OpenAPI documents: OK`; the surface equals the backend's own `API_ROUTES`/`AUTH_ROUTES` | **Phase 2 M0 stays OPEN**: the Dev A/B/C sign-offs are an **independent-review blocker** |
| **R-1** | **Retention periods adopted** | SecurityEvent **90 d**; Session, AuditLog, ContextClaim **365 d**; User and ReviewerIdentity **active + 365 d**; review, knowledge and research records **pilot + 365 d**. Every family carries a period | `PHASE3_RETENTION_POLICY.md` v2.0 §3, with conflicts **C-1 to C-7** flagged | **C-1** (`User` has no deactivation timestamp — a schema change) and **C-2** ordering stay open; nothing is enforced |
| **R-2 / R-3 / R-4** | **A separate owner-controlled, least-privileged maintenance implementation** | dry-run by default; disposable projects only; pre-deletion dump; audit record; verification against the plan; **`cbdc_app` never granted deletion**; append-only protections untouched; **no existing data deleted** | `infra/scripts/retention_maintenance.py`; **live evidence 22/22, `RESULT: OK`** (`retention_maintenance_check.py`); the privilege prepared **statement by statement and UNAPPLIED** in `PHASE3_RETENTION_GRANT_PROPOSAL.md` | **R-5 is NEW and UNDECIDED** (the pre-existing `cbdc_retention` grants, §1.1 of the policy). **N-8 stays MANDATORY and UNMET** |
| **B-4 / E-2** | **The default-deny design approved for PRIVATE VERIFICATION — not automatic closure** | T-13 and AD-10 §3.6 probes 1 to 8 evidenced, with positive **and** a working negative control | `PHASE3_B4_INFERENCE_EGRESS_EVIDENCE.md`; `e2e/p3_inference_egress.py`, **23/23 `RESULT: OK`** | **Stage 4 NOT recorded, so `E-2` is OPEN**: the evidence is not in CI, the overlay is **off by default**, and stage 2's named reviewers do not exist. Recorded as **G4-E** |
| **G4-B** | **N-3 and N-4 REQUIRED, no waivers** | N-3's failure mode enforced at container start; N-4's stages 1 to 3 evidenced | `PHASE3_GATE4_DECISION_PACK.md` §7 | the HSTS **value** is the deployer's and E-8's to confirm; stage 4 open |
| **G4-C** | **Research-only wording adopted** | §4.2's permitted and forbidden wording is the limit for the exposed pilot | same | — |
| **G4-D** | **Neither `/metrics` nor `/ready` on the exposed origin** | enforced in the served configuration, verified live and mutation-checked; `/ready` stays open on the container-loopback listener | same | publishing the metrics surface remains a Gate 4 capability and is **not sought** |
| **D-F2** | **Option (ii), fail closed** (recorded 8 December, implemented) | the restore refuses to report success while the privilege split is missing | `infra/scripts/db_backup.py`; **live 9/9 `RESULT: OK`** | — |
| **D-F3** | **Superseded by R-1 to R-4** | — | — | — |
| **D-F5** | **Unchanged privately; not exposed** | = **G4-D** | — | — |

**None of these approves `G4-A`, opens a gate, activates a gated feature,
exposes a service or authorizes a deployment.** `G4-A` needs **E-8**, which
**D-26 §1.1** says solo approval cannot substitute for.

---
**Prepared under D-26: no independent human review exists, and D-20 is NOT
satisfied.**

**Objective these are judged against: Option B — a production-oriented research
pilot with an authorized deployment.** That objective changes two of the five
recommendations from what a purely private pilot would warrant, and both changes
are toward **closing** a gap rather than recording it as accepted. Where a
limitation is genuinely acceptable, this document says why; where it is only
*currently tolerated*, it says that instead and names the prerequisite.

**What this document deliberately does not do:** it accepts no release
limitation by default, activates no policy, changes no privilege, and proposes
no change to any threshold, budget, acceptance criterion, gate or exit
criterion.

---

## Summary

| # | Subject | Recommendation | Changes code? | Blocks release? |
|---|---|---|---|---|
| **D-F2** | Backup and restore privilege handling | **(ii) Fail closed** — make the missed step impossible, do not rely on the operator reading step 2 | Yes, ~15 lines + one test, **needs this authorization** | No, but it is a recovery-correctness gap on a deployed pilot |
| **D-F3** | Retention | **Record the position now; enforcement becomes a named Gate 4 prerequisite, NOT an accepted limitation** | No | Not before Gate 4; **yes** before an exposed pilot runs for long |
| **D-F5** | `/ready` and `/metrics` authentication | **Unchanged privately; `/ready` and `/metrics` are NOT exposed, and that is recorded as G4-D's answer rather than left open** | No | No |
| **D-F7** | OpenAPI normative status | **(a) Adopt as normative under D-26, with disclosure** — a deployed API should not ship a spec labelled "not normative" | No | No, but it is a consumer-facing defect if left |
| **D-F9** | Gate 1 / `ppoProjected` | **Record Gate 1 as DECIDED-CLOSED for the pilot.** Not "left undecided", not opened | No | **Yes** — exit criterion 10 needs a Gate 1 *decision* |

---

## D-F2 — Backup and restore privilege handling

### The measured fact

`infra/scripts/db_backup.py:47-48` carries `--no-privileges` in **both**
`DUMP_ARGS` and `RESTORE_ARGS`. `infra/scripts/restore_privileges_check.py`
(**8/8, `RESULT: OK`**) measured the consequence with R-5's own commands:
**32** `cbdc_app` table grants before, **0** after, `verify-db-roles.mjs`
reporting `RESULT: FAIL (28 mismatched or not run)`, first problem
`FAIL SELECT User expected allowed got denied`. Re-applying the unchanged
`db-roles.sql` restores **exactly 32** and the verifier passes.

`PHASE3_AD8_BUDGETS.md` §8.3.1 (v0.9) now documents R-5 as **three** steps, and
`PHASE3_AD8_BUDGETS.md:690` states that removing `--no-privileges` is **not
authorized**.

### Why this is not simply closed

The documentation is correct and the procedure works. But an operator who
performs step 1 and step 3 and skips step 2 restores a database the application
cannot read, and **`db_backup.py` reports success**. On a deployed pilot, the
failure surfaces as `permission denied` at the backend's first query — which
reads as an application fault, not an incomplete recovery. **That is the
scenario AD-8 §8.3.1 warns about in prose and the code does nothing about.**

### Options

| Option | Change | Assessment |
|---|---|---|
| **(i) Keep as is** | none | The procedure is the control. **Adequate privately; weak for a deployment**, because it depends on an operator reading three steps under incident pressure |
| **(ii) Fail closed** ✅ | After a restore, `db_backup.py` runs `verify-db-roles.mjs` and **refuses to report success** until it is green, printing the two remaining steps if it is not | Makes step 2 unskippable without changing what a backup contains or any privilege. ~15 lines, one test. **Touches the recovery path, so it needs this authorization** |
| **(iii) Drop `--no-privileges`** | remove from both tuples | **Recommended against.** It makes the dump artefact privilege-bearing, interacts badly with `--no-owner` on a cross-role restore, and changes what a backup file is. The grant source of truth should stay `db-roles.sql` |

### Recommendation and exact text

> **D-F2 DECIDED: option (ii).** `infra/scripts/db_backup.py` is authorized to
> run the existing `verify-db-roles.mjs` after a restore and to **refuse to
> report success** until it passes, printing the remaining R-5 steps on failure.
> **`--no-privileges` stays on both `DUMP_ARGS` and `RESTORE_ARGS`**, no grant,
> role, schema or migration changes, `db-roles.sql` is unchanged and remains the
> sole source of truth for privileges, and **AD-8 §8.3.1's three-step R-5 is
> unchanged** — this makes step 3 enforce step 2, it does not replace them.
> A targeted test asserting both the refusal and the success path is required
> before the change is recorded as complete.

**If (ii) is refused,** record **(i)** explicitly — *"R-5 stays a documented
three-step procedure; the code will not enforce it"* — so the residual risk is
on the record rather than implied.

---

## D-F3 — Retention

### The state

Retention is **unenforced everywhere**, by owner decision **D-5**.
`cbdc_retention` is **granted nothing**, deliberately, so **no role can erase a
quarantined item, a review decision, an observation event or a knowledge
update**. `AD-10` §6's Storage row names **90 days** for the security-event
table; nothing implements it. The append-only property is a **control**, not an
oversight, and 3.6-S proved it live (43/43).

### Why this must not be recorded as "accepted"

Privately, indefinite retention of synthetic data and a handful of real values
is harmless. **A deployed pilot is different in two ways:** it accumulates
security events, audit rows and displayed-context claims from real authenticated
users over time, and it carries a documented 90-day figure it does not honour. A
document that states a retention period and a system that ignores it is worse
than a system with no stated period.

**At the same time, the obvious fix is the wrong one.** Granting any `DELETE`
to `cbdc_app` would destroy the only database-level integrity control the
project has. Retention enforcement must not be bought with the append-only
property.

### Recommendation and exact text

Two parts, and the second is the one that matters.

> **D-F3 DECIDED, part 1 — the position, effective now.** For the private
> pilot, **retention is unenforced and append-only-by-privilege is the recorded
> position.** `cbdc_retention` stays **granted nothing**; no role holds
> `DELETE`, `TRUNCATE` or `UPDATE` on any audit, observation, quarantine, review
> or knowledge table. **AD-10 §6's 90-day figure is hereby recorded as
> aspirational and not in effect**, so no document claims an unenforced control.
>
> **D-F3 DECIDED, part 2 — the prerequisite.** Retention enforcement is added to
> `PHASE3_GATE4_DECISION_PACK.md` §4 as a **named Gate 4 prerequisite (N-8)**,
> **not an accepted limitation**. Before an exposed pilot may run, a written
> retention schedule must exist naming, per table family: the data class, the
> period, the enforcement mechanism and the review date. Any mechanism that
> requires a privilege change needs **its own proposal derived statement by
> statement**, in the form of `PHASE3_37S_HANDOFF_GRANT.md`, and **must not
> grant `DELETE` to `cbdc_app`** — a separate owner-run maintenance path is the
> expected shape.

**What this costs now:** one written position, no code. **What it prevents:** an
exposed pilot accumulating user-attributable audit data under a retention
promise nobody keeps.

---

## D-F5 — `/ready` and `/metrics` authentication

### The state

`/metrics` requires `OBSERVABILITY_TOKEN` when `OBSERVABILITY` is on — a
32-character floor, constant-time compare, **container-loopback only**, and the
token is read with `readSecret` so it is not forced through `docker inspect`.
**`/ready` is open deliberately**, so a token can never block a restart.
`OBSERVABILITY` and `OBSERVABILITY_TOKEN` are both **off/unset by default**.
Recorded limitation **P-4**: the metrics surface has no authentication at the
network level and is container-loopback only.

### Assessment

The private design is correct, and the reason `/ready` is open is a good one:
a health endpoint that can fail authentication is a health endpoint that can
prevent recovery. **The real question is not whether to authenticate `/ready`;
it is whether either endpoint is reachable from an exposed origin at all.**
Leaving that question open — as the earlier plan did — is the thing to avoid,
because an exposure decision taken under time pressure will default to
whatever the reverse proxy happens to do.

### Recommendation and exact text

> **D-F5 DECIDED.** Inside the private environment, `/metrics` stays behind
> `OBSERVABILITY_TOKEN` and **`/ready` stays unauthenticated**, so no token can
> block a restart. For the exposed pilot, **both are answered now rather than
> deferred: neither `/metrics` nor `/ready` is served on the exposed origin.**
> `/metrics` stays container-loopback only, and liveness and readiness are
> reached only from inside the deployment's own network. This is recorded as the
> **answer to `PHASE3_GATE4_DECISION_PACK.md` G4-D**, which an external reviewer
> may tighten but need not re-open. **Publishing the metrics surface remains a
> Gate 4 capability** (**D-6**, **D-16**) and is not sought.

**No code change. No default change.**

---

## D-F7 — OpenAPI normative status

### The state

`contracts/openapi/app.v1.yaml` and `contracts/openapi/inference.v1.yaml` (both
**0.4.0**) are **DRAFT and not independently normative**.
`docs/PHASE2_API_CONTRACT.md` **v0.4 is authoritative**, and
`infra/scripts/check_contracts.py` **enforces their agreement in CI** — so
drift is already prevented mechanically. Approval was assigned to **Dev A, B and
C**, three people who do not exist under D-26. It is the **last open part of
Phase 2 M0**.

### Why the recommendation changes for Option B

A private research stack can live with a DRAFT spec, because the only consumer
is the project. **A deployed pilot has consumers who read the machine-readable
spec** — and shipping one labelled *"DRAFT, not independently normative"* while
the real contract is a Markdown document is a documentation defect that the
consumer discovers at the worst moment. The mechanical guarantee that would
justify the normative label **already exists** in CI; what is missing is only
the label.

### Options

| Option | Text | Assessment |
|---|---|---|
| **(a) Adopt as normative under D-26** ✅ | The owner adopts both files as normative alone, disclosing that no independent reviewer approved them | **Honest and useful.** The CI checker already does the work the label implies. The disclosure is the same one every other document in this project carries |
| **(b) Stay DRAFT** | They stay DRAFT for the pilot; contract v0.4 remains the sole normative definition, disclosed in the release notes | Accurate, costs nothing — but leaves a deployed API with no normative machine-readable spec |

### Recommendation and exact text

> **D-F7 DECIDED: option (a).** `contracts/openapi/app.v1.yaml` and
> `contracts/openapi/inference.v1.yaml` (0.4.0) are **adopted as normative by
> the project owner**, with the disclosure that **no independent reviewer
> approved them (D-26, D-20 unsatisfied)**. `docs/PHASE2_API_CONTRACT.md` v0.4
> **remains authoritative where the two differ**, and any difference remains a
> bug in the OpenAPI file, enforced by `infra/scripts/check_contracts.py`.
> **Conditions:** `check_contracts.py` must be green on the release commit; and
> the three related Phase 2 open items stay open and are disclosed —
> the **response-size limit** on inference responses, **AD11-D8's provisional
> `AuditLog` `action`/`outcome` values**, and **Q20**'s deferred fixture-backed
> mock mode (`INFERENCE_MODE=mock` returns **503** on every inference-backed
> route). This closes **Phase 2 M0**.

**No file content changes** — only the status note at the top of
`PHASE2_STATUS.md` and `contracts/README.md`, which is a follow-up edit once the
decision is recorded.

---

## D-F9 — Gate 1 and `ppoProjected`

### The state

`PHASE3_GATE1_APPROVAL.md` v1.0 is prepared; **`G1-A`, `G1-B` and `G1-C` are all
`☐ not decided`**. `services/inference/config/approved_checkpoints.json` is
`{"approved": []}`, no checkpoint is mounted, `GET /api/v1/meta` reports
`enabled: false, status: "experimental", checkpoint: null`, an analyst receives
**409 `POLICY_DISABLED`**, a viewer 403, and a comparison marks it `skipped`.
**`G1-8`** records that **D-19 and D-20 are both unsatisfied** and that *"a
mechanical check is not human review"*.

### The fact that should decide it

**`ppo_projected` completion is identical to the liquidity-aware waterfall's to
four decimal places, for every one of the six checkpoints, in every Stage 1F
scenario.** The inference-time capacity projection caps allocations at capacity,
so completion is determined by feasibility, not by the learned policy. The six
checkpoints differ only in reward, by **±0.007** — inside Stage 1F's
inconclusive range. The pack's own recommendation of `seed42_entropy000` rests
on the project defaults and on it being the checkpoint the insensitivity
diagnostic used; its better reward difference (+0.0073) is disclosed by the pack
as **the weakest reason** and as **selection on an already-examined evaluation
set**.

Alongside that: PPO is **not** shown to beat the waterfall (+0.0017
[−0.013, +0.016] at baseline, inconclusive in five of six scenarios); the
trained policy is **not liquidity-aware on its own** (0.32–0.35 share while
liquidity fell tenfold; **15.6%** completion under outage without the projection
against **96.5%** with it); the environment's reward accounting is **flawed**
under liquidity shortage (inflating reward by up to **0.036**, larger than most
policy differences); and reward weights are **λ = 1.0 placeholders** that flip
rankings at λ_latency = 2.

### Why "leave it undecided" is not acceptable

**Official exit criterion 10** requires *"each gate has a written decision
record, including any waiver and its rationale."* An undecided gate fails that
criterion. **A decision to keep a gate closed satisfies it; silence does not.**

### Recommendation and exact text

> **D-F9 DECIDED: Gate 1 is DECIDED-CLOSED for the Option B pilot.** On the
> evidence in `PHASE3_GATE1_APPROVAL.md` §1 to §5, and on the determining fact
> that **`ppo_projected` completion is identical to the waterfall's to four
> decimal places on all six checkpoints in every scenario** — so the gate
> unlocks no measurable user-facing benefit — Gate 1 is **not opened**:
> **`G1-A` is DECLINED for this pilot**, which makes **`G1-B` and `G1-C` moot**
> and leaves `approved_checkpoints.json` at `{"approved": []}` with
> `ppoProjected` **disabled**. The reasons are recorded as: the absence of
> measurable benefit; **D-19 unsatisfied** (no Dev A / Dev C technical review);
> **D-20 unsatisfied**; and **no waiver sought or granted**. The pilot ships
> with `cheapest_feasible` and `liquidity_aware_waterfall`.
> **This is a decision, not a deferral**, and it satisfies exit criterion 10 for
> Gate 1. Re-opening it later requires a fresh **G1-A** decision **and** the
> separate **G1-C** activation authorization, which this decision does not
> grant.

**What this costs:** nothing user-facing. **What it buys:** criterion 10's
fourth open item becomes three, and no claim about PPO is made anywhere.

---

## What remains after all five are recorded

| Still needed | Nature |
|---|---|
| **E-8** external security review | **External. Blocks Gate 4, criterion 5's exposed half and any deployment** |
| **G4-A to G4-D** | Decidable only once E-8 exists |
| **N-3** a real HSTS max-age for the exposed origin | A Gate 4 prerequisite, **not** a waiver |
| **N-4 / E-2** B-4 and **T-13** positively tested | A Gate 4 prerequisite |
| **D-20** second-reviewer coverage of existing grants | External; upgrades standing, blocks nothing technical |
| **E-1** independent review of eight architecture documents | External |
| **Release notes** carrying the accepted limitations and the D-20 disclosure | Drafting only |
