# CBDC Liquidity Router — Claude Code Project Instructions

## Project objective
Build and evaluate a reinforcement-learning-based liquidity routing prototype for cross-border CBDC transactions. The routing policy allocates each transaction across feasible bridge venues while accounting for available liquidity, congestion, cost, and risk. Stage 1D is implemented and experimentally evaluated (see `docs/STAGE1D_RESULTS.md`). Stage 1E (Cognee / semantic memory) is complete as an infrastructure milestone; populating it with real regulatory knowledge is deferred (see `docs/STAGE1E_MEMORY.md`). Stage 1F (comprehensive backtesting and evaluation) is complete; see `docs/STAGE1F_RESULTS.md`. Major Phase 1 open research items are listed under Current research status.

## Mandatory working rules
- Treat the live repository as the source of truth. This file and `docs/PROJECT_HANDOVER.md` are handover context, not proof that every described file or setting is still present. Inspect the current implementation before changing it.
- Preserve Stage 1A, 1B, 1C and 1D behaviour and regression tests. Do not refactor or alter their semantics as part of later work unless explicitly requested and justified.
- Make the smallest change that addresses the task. No unsolicited scope expansion, architecture rewrites, data regeneration, reward redesign, or hyperparameter changes.
- Before edits: inspect `git status`, current branch, recent commits/tags, and the relevant files. Never overwrite uncommitted user work.
- Do not commit, push, reset, rebase, delete, or rewrite history without explicit approval.
- Do not overwrite prior experiment outputs or checkpoints. Use a new timestamped experiment directory for every run.
- Do not tune against the held-out test split. The 100-row Stage 1D test set has already been examined; treat it as an experimental evaluation set, not a pristine final holdout. The three synthetic holdouts (seeds 20261102, 20261103 and 20261104) have also now been evaluated and reported, so they are no longer untouched either. All data ends at 2025-09-30, so no genuinely independent out-of-time holdout can be generated without extending the data.
- Keep data provenance explicit. Do not silently change real/synthetic data flags, labels, transaction regimes, regulatory caps, liquidity semantics, or baseline definitions.
- Never invent results. Report exact commands, test counts, metrics, seeds, and output paths. Distinguish measured outcomes from hypotheses.
- Do not put secrets, credentials, private keys, service-account JSON, `.env` files, or access tokens in source control or handover documents.

## Known environment and core commands
The developer previously used Windows PowerShell, Python 3.10.11, a project `venv`, and an NVIDIA GeForce RTX 3050 Laptop GPU with 6 GB VRAM. A CUDA-enabled PyTorch build was verified (`torch 2.13.0+cu130`, `torch.cuda.is_available() == True`). Re-check on the active machine before relying on this.

Activate the environment (if present):
```powershell
.\venv\Scripts\Activate.ps1
```

Run the Stage 1D tests:
```powershell
python tests/test_stage1d.py
```

Run the complete test suite:
```powershell
python -m pytest tests/
```

Last recorded passing result: **193 passed, 9 warnings** (17 Stage 1A + 26 Stage 1B + 13 Stage 1C + 35 Stage 1D + 20 capacity projection + 18 Stage 1E + 33 Stage 1E Cognee adapter + 15 Stage 1E audit + 16 Stage 1F). The Stage 1E Cognee tests are mocked; they need no network, LLM or provider. The 9 warnings are the known pandas `pct_change` FutureWarnings from `macro_risk.py`. Re-run to establish current status; do not assume this remains true after changes.

`python -m pytest tests/` collects the Phase 1 suite only. The Phase 3 ingestion suite and the A-4
demonstrations live outside the root `tests/` folder and are run separately, from the repository root:

```powershell
cd services\ingestion ; python -m pytest -q ; cd ..\..
python infra\testing\a4_demo\run_demo.py
python infra\testing\a4_demo\run_fixture_demo.py
```

Last recorded result at merge `549907b`, on Python 3.10.11: **1487 passed in 17.0s** for the ingestion suite,
30/30 checks across 6 scenarios for `run_demo.py`, and 12 fixture cases plus the breaker sequence
(`RESULT: OK (0 failing)`) for `run_fixture_demo.py`. Both demonstrations exit non-zero on any failed
expectation. They need no dataset, Docker image, env file, token or network; see
`infra/testing/a4_demo/README.md`. The ingestion component itself runs on host loopback with
`cd services\ingestion ; python -m cbdc_ingestion` and is **not** a Compose service.

## Main Stage 1D data splits (verify files exist)
- `data/processed/stage1d_transactions_train.csv` — 500 rows
- `data/processed/stage1d_transactions_validation.csv` — 100 rows
- `data/processed/stage1d_transactions_test.csv` — 100 rows

Known Stage 1D test-regime counts in the recorded entropy experiment: 48 `splitting_needed`, 33 `near_boundary`, 19 `below_cheapest`; `exceeds_combined` was absent from this particular test split.

Additional synthetic holdouts were generated by the unchanged generator, using its "test" date window. Each has already been evaluated:
- `data/processed/stage1d_transactions_holdout_seed20261102.csv`: 500 rows.
- `data/processed/stage1d_transactions_holdout_datedisjoint_seed20261103.csv`: 500 rows; the test split's dates are excluded.
- `data/processed/stage1d_transactions_holdout_datedisjoint_v2_seed20261104.csv`: 500 rows; the dates of both the test split and the seed-20261102 holdout are excluded.

## Architecture landmarks (verify paths and APIs)
- `src/envs/cbdc_env.py` — core environment and execution/reward interaction.
- `src/envs/dynamic_bridge_state.py` — dynamic bridge liquidity/congestion state lookup.
- `src/envs/stage1d_raw_obs_wrapper.py` — Stage 1D raw-observation path.
- `src/models/ppo_actor_critic.py` — PPO actor-critic and masked Dirichlet allocation policy.
- `src/training/ppo_train.py` — PPO training and update loop. The default is `ENTROPY_COEF = 0.0`; `EXPERIMENTAL_ENTROPY_COEF = 0.005` is kept for comparison only.
- `src/training/capacity_projection.py` — inference-time capped-simplex projection, used in evaluation only.
- `src/backtesting/` and `run_stage1f_backtest.py` — Stage 1F backtest: in-memory stress scenarios, leakage guards, the paired-statistics harness and analysis. Evaluation only.
- `data/knowledge/regulatory_facts.json`, `src/memory/knowledge.py`, `src/memory/provider.py` — Stage 1E knowledge base and `StaticMemoryProvider`, the only authority for feasibility.
- `src/memory/cognee_layer.py` — the environment's memory wrapper; must keep the pre-1E constraints, logic and reason strings.
- `src/memory/cognee_adapter.py`, `src/memory/explanation_audit.py` — optional Cognee retrieval, for explanations and audit only. Never import these from `src/envs`, `src/training` or `src/models`.
- `src/training/evaluate.py` — evaluation against baselines on the shared environment execution path.
- `src/training/baselines.py` — cheapest-feasible and liquidity-aware waterfall policies.
- `src/training/metrics.py` — completion, bridge-use, allocation and regime metrics.
- `src/training/risk_proxy.py` — risk proxy.
- `src/training/cost_baseline.py` — lagged real RPW cost baseline lookup, with a documented synthetic fallback for ARE→MEX.
- `src/training/transaction_generator.py` — regime-stratified transactions and ground-truth regime assignment.
- `src/preprocessing/synthetic_bridge_expansion.py` — synthetic venue expansion, if present.

## Required workflow for every coding task
1. Inspect the relevant code, tests, data schemas, and git state.
2. Explain the proposed change and its scope before editing when the task is non-trivial.
3. Make only the requested change.
4. Add/update targeted tests without removing existing tests.
5. Run targeted tests, then `python -m pytest tests/` when feasible.
6. Report files changed, exact commands and outcomes, warnings, limitations, and any unrun tests.
7. Save experiment artefacts in a new directory and preserve previous runs.

## Current research status
Stage 1D experiments are finalized. `docs/STAGE1D_RESULTS.md` has the numbers and output folders; it is the authoritative summary.

- **Entropy:** the paired multi-seed comparison (seeds 42, 123 and 2026, validation) showed no consistent benefit from 0.005. The mean reward difference was −0.0007 ± 0.0014. The default is **0.0**.
- **Failures:** every diagnosed PPO failure was a `splitting_needed` transaction in GBR→PHL, caused by over-allocating one bridge beyond its liquidity with no redistribution.
- **Capacity projection:** inference-time projection raises PPO completion to the waterfall's level on every checkpoint, on validation and on all holdouts (+3.6 to +6.8 points on the holdouts). It involves no retraining, and it is a correction applied after the policy, not learned behaviour.
- **PPO vs waterfall on reward is inconclusive.** Projected PPO minus waterfall ranges from −0.0033 to +0.0051 across the five holdout views, and projected PPO wins on 2 to 6 of the 6 checkpoints. Do not claim PPO beats the waterfall.
- **No independent out-of-time holdout exists.** The holdouts share the test period, and most rows' 30-day history windows overlap already-examined dates.

**Stage 1F** is complete; `docs/STAGE1F_RESULTS.md` and the run in `outputs/backtests/stage1f_backtest_20261102_023545/` are authoritative.
- **The projection is what makes PPO capacity-aware.** It raises PPO's completion to the waterfall's level in every scenario: +4.6 points at baseline [+2.5, +6.9], and up to +81 points under a cheapest-venue outage. All gains are significant (Holm p < 0.001, 6 of 6 checkpoints).
- **The trained PPO policy barely responds to liquidity.** In a diagnostic on one checkpoint and 100 transactions, its share to the fee-cheapest venue stayed at 0.32–0.35 while that venue's liquidity fell tenfold (mean change 0.006). The share exceeded the venue's capacity in 94% of outage transactions, against 13% at baseline. Without the projection, PPO completes on average only **15.6%** of transactions in the outage (range 6.1–41.2% across the 6 checkpoints), against 96.5% with it.
- **PPO is not shown to be better than the waterfall on reward.** Projected PPO minus the waterfall is +0.0017 [−0.013, +0.016] at baseline, inconclusive, and inconclusive in five of six scenarios. The one significant gain, under the outage, is +0.0046 [+0.0005, +0.0092] (Holm p 0.042). It's small and disappears when latency is weighted at 0.5. Original PPO is significantly *worse* than the waterfall at −50% liquidity (−0.024) and under the outage (−0.236).
- **The environment's reward accounting is flawed under liquidity shortage.** It doesn't count never-requested amounts as unrouted, which inflates the waterfall's and projected PPO's reward by up to 0.036 at −50% liquidity. That's larger than most of the policy differences. Stage 1F uses amount-based reward for stress comparisons.
- **Rankings depend on the placeholder reward weights.** At λ_latency = 2, even cheapest-feasible scores highest under congestion stress.
- **Do not claim** that PPO beats the waterfall, or that PPO is liquidity-aware on its own.
- **Use amount-based unrouted and reward under liquidity stress,** not the environment's figures.
- **Limitations:** No genuinely independent out-of-time data exists: all data ends 2025-09-30. The holdouts share the test period, with overlapping 30-day history windows. Data, liquidity and congestion are synthetic. Stress scenarios are uniform multipliers, not calibrated shocks. Reward weights are placeholders. The equivalence margins were chosen after Stage 1D results were seen (disclosed). The insensitivity diagnostic covers one checkpoint.

**Open research items** (none started; several need approval):
  - **independent out-of-time data:** extend the data past 2025-09-30 (needs new or regenerated data and approval);
  - **reward accounting:** the environment counts unrouted as requested − executed, which hides never-requested amounts. Fixing this changes the reward and needs an approved change;
  - **reward weights:** calibrate them (all λ are still 1.0 placeholders);
  - **learned capacity awareness:** make PPO itself respond to liquidity, through training changes (needs approval), or formally adopt the projection as part of the policy;
  - **realistic stress:** calibrated, historically grounded stress scenarios;
  - **Stage 1E knowledge content:** populate it with real, cited facts.

**Stage 1E** is complete as an infrastructure milestone; `docs/STAGE1E_MEMORY.md` is authoritative.
- **Feasibility comes only from the deterministic knowledge base**, through `StaticMemoryProvider`. Cognee is limited to explanations and audit, and knowledge is never a PPO input.
- **Never invent facts.** New facts need a real, cited source. `verified: true` is only for checked `real_*` sources.
- **Approval needed:** letting dated or corridor-scoped facts affect feasibility requires an approved environment change.
- **Keep the cap in sync:** the generator's $500K cap must equal the knowledge-base cap, which a test enforces.
- **Live Cognee runs:** use local Ollama, with the settings in `docs/STAGE1E_MEMORY.md`, including `CBDC_COGNEE_DLL_DIR` on Windows. They require `--yes`.
- **Storage:** `.cognee/` is git-ignored and rebuildable.
- **Deferred:** real knowledge population, and measuring retrieval quality.

## Long-Term Project Roadmap

Refer to `docs/FUTURE_PHASES_ROADMAP.md` for the complete
three-phase product architecture and long-term vision.

The three major phases are:

1. Major Phase 1 — Offline AI/RL Foundation
   - Internal stages 1A–1F.
2. Major Phase 2 — Full-Stack Web Orchestration.
3. Major Phase 3 — Real-Time Streaming & Production.

Current phase status (4 December 2026):

- **Phase 2** is integrated and merged into `main` (PR #14, merge commit `28da68f`). All 11 CI check runs passed on that commit, and integration sign-off is recorded. This is not production readiness. The OpenAPI files remain DRAFT (`docs/PHASE2_API_CONTRACT.md` v0.4 is normative), `ppoProjected` stays disabled, and the open items in `docs/PHASE2_STATUS.md` remain open.
- **Phase 3** is in milestone **3.1** (architecture), with **D-24**, the bounded **3.3-A** synthetic adapter layer and the bounded **3.3-S** A-4 fault-injection work ("Target A") **implemented, merged and feature-complete on `feature/phase3-platform`** (PR #42, merge commit `549907b`, all reported CI check runs passed) — **not on `main`**, which is still at the Phase 2 state. Target A is **synthetic-only and local-only**: no provider, credential, transport, egress or network, `usage: display_only` on every envelope, the D-24 generator still the service default, and no registry record selecting the A-4 adapter. The scope and authorization records are `docs/PHASE3_SCOPE.md` §2.2.4, `docs/PHASE3_33A_AUTHORIZATION.md` v1.3, `docs/PHASE3_MILESTONE_3_1_PLAN.md` and, for A-4, `docs/PHASE3_A4_INTERFACE.md`. On **26 November 2026** the owner confirmed the **AD-1 §4 placement** (AD-1 Part 2 v0.7, satisfying **D-22**), extended **AD-4 v0.2** to milestone 3.3, approved **AD-5 v0.8** and **AD-12 v0.4** (Part A; Part B and the load modes deferred), partially approved **AD-8** (synthetic rows only), and approved the bounded **3.3-A** scope, exclusions and acceptance criteria. On **27 November 2026** the owner **granted AD4P2-Q2 for Phase 3.3-A only**, which authorizes criterion 8's "one active generator configuration per `source_id`" clause on the registry-selected synthetic adapter path; **AD-4 Part 2 is still not approved as a document** and the **C-1 derivation is unchanged**. **That record authorizes no further implementation**: it covers criterion 8's clause on the registry-selected synthetic adapter path only, and the implemented Target A work stays within the bounded 3.3-A and 3.3-S authorizations already granted. On **3 December 2026** the owner approved the **consolidated milestone 3.1 architecture package** (`docs/PHASE3_3_1_APPROVAL_PACKAGE.md` §11; scope §2.2.7), under **D-26** and subject to three conditions: **AD-4 Part 2** (v0.3), **AD-2**, **AD-10** (v0.3), **AD-11**, **AD-3**, **AD-7**, **AD-8 as a whole**, **AD-6 Part 2**, **AD-9**, **AD-12 Part B** and **AD-13** are now approved **documents**, with the policy decisions **P-1 to P-11**. **AD2-D3 took the lower AD-8 §6.2 capacity envelope.** These are architecture decision records only: **no code, migration, privilege change, role, schema, trigger, network change or deployment is authorized, no milestone is started, and no gate passes.** **AD-6 is approved as a design decision and is NOT enforced on either half**; **AD-11 Part A is preserved unchanged** and its role subset is the only database enforcement in effect. **Still open and preserved:** the gap-safe replay **mechanism** (AD2-D8 = AD11-D14), **B-4**, **AD10-D8** (TLS), AD-12's **§3.3 load modes**, **AD5-Q6**, the unmet evidence **E-1 to E-14** and the **unresolved independent reviews** of five approved documents. **Exit criterion 9 remains unmet** — AD-8 records the budget, but no load test exists and T6 is not instrumented. *(Updated 4 December 2026: **T6 is now instrumented** behind the harness-only `VITE_T6_PROBE` flag, so **E-3 / gap 1a is closed** and the AD-8 §3 segment budgets are measured — but **exit criterion 9 is still unmet**: no load test exists, AD-8 §6.2's **20/s sustained, 100 burst** envelope has never been driven, and **§6.2.1's escalation is untouched**.)* **Manual observations remain DISABLED under D-26, a waiver is never independent confirmation, and `confirmed: false` is not implemented.** **P-3** narrowed the 3.2 "dev mode removed" item to: dev auth is removed from the **OIDC-only pilot deployment path** and retained **only for isolated Phase 2 and D-24 regression tests**; the dev-auth code is not deleted and the in-process harness default remains. On **3 December 2026** the owner also **granted the Phase 3.3-S synthetic exit**, on the evidence record `docs/PHASE3_33S_EXIT.md` and subject to two conditions that were checked and hold: **3.3-S is REACHED**. That is a **milestone exit, not a gate** — A-4's faults are **in-process and simulated, with no real network fault exercised**, the live-transport set (TLS, DNS, socket reset, redirect following, A-9 T-5 egress) stays outstanding, **all four gates stay CLOSED**, and 3.4 was not started at that point. **On 3 December 2026 the owner then granted the Phase 3.4-S synthetic exit: 3.4-S is REACHED**, on the record `docs/PHASE3_34S_EXIT.md` and the passing CI at commit `9eb5a57` of `feature/phase3-target-b` (`tests`, `phase2-docker` and all twelve `phase3-observations` jobs green, including the mandatory `phase34-handoff-e2e` job). 3.4's prerequisites were met first: **AD2-D8 = AD11-D14** was decided as the **XID-watermark** mechanism (`commit_xid xid8`, replay order `(commit_xid, seq)`, the position a watermark XID) and **AD-3 H-1** as the **durable spool** with a versioned private handoff, acknowledgement only after durable acceptance and idempotent retry; the work was authorized slice by slice (`docs/PHASE3_34S_AUTHORIZATION.md` for 3.4-S1, `PHASE3_34S2_AUTHORIZATION.md`, `PHASE3_34S3_AUTHORIZATION.md` with the narrow **AD-1 §3.6 [P-6]** amendment of one named spool volume, and `PHASE3_34S4_MIGRATION_PROPOSAL.md` Parts A and B). **It is a milestone exit, not a gate**: **all four gates stay CLOSED**, operation is **synthetic-only** in the private environment, and the **D-24 defaults are unchanged** — the generator and `GET /v1/latest` are still the service default, the spool exists only with `CBDC_INGESTION_SPOOL_DIR` and the backend half only with `OBSERVATIONS_HANDOFF=on`, both empty by default. **The exit record's limitations L-1 to L-7 are part of the grant**: delivery is **at-least-once with an idempotent effect, never exactly-once**; a full spool **refuses** new events and counts that **pre-acceptance** loss (**S-2**); observed and simulated state is kept distinct **by query, not by privilege** (**S-5** — migration Part C is unapplied, **AD-11 Part A's privileges are untouched**, and **real observed data must not be admitted** on this path); there is **no capacity or latency evidence** (T6 is still uninstrumented, so **exit criterion 9 stays unmet** and AD-8 §6.2.1's escalation is untouched); **no real network fault** has been exercised; and the **full Compose overlay with the handoff on has NOT been run**. **On 4 December 2026 the owner then granted the bounded Phase 3.5-S synthetic exit: 3.5-S is REACHED**, on the record `docs/PHASE3_35S_EXIT.md` v1.1 and — as the grant's condition, checked and holding — the passing CI at commit `ae8dd95` of `feature/phase3-target-b`: `tests`, `phase2-docker`, `phase3-oidc-smoke` and `phase3-observations` all green (21 check runs, 20 success, 1 skipped, 0 failures), `phase3-observations` 12/12 on its **successful rerun** (attempt 2; the handoff end-to-end job had failed on attempt 1 at the same tree). 3.5-S's prerequisites were met first and the work was authorized by `docs/PHASE3_35S_AUTHORIZATION.md` and `PHASE3_35S2_AUTHORIZATION.md` v1.1. **It is a milestone exit, not a gate**: **all four gates stay CLOSED**, operation is **synthetic-only** in the private environment (D-16), and the **D-24 defaults are unchanged** — the generator and `GET /v1/latest` are still the service default, `CONTEXT_CLAIMS` and `OBSERVATIONS_ROUTE_STATUS` are **both off by default**, `VITE_T6_PROBE` is harness-only so **no timing path exists in a default build**, `ppoProjected` stays **disabled** and the OpenAPI files stay **DRAFT**. The AD-8 §3.1, §3.2 and §3.4 budgets are **measured** (T1→T6 p95 **478.7 ms** of ≤ 1000 ms over 599 samples; T5→T6 p95 **0.9 ms**; reconnect-to-render p95 **1031.1 ms** of ≤ 5000 ms over 8 samples; first snapshot p95 **53.4 ms** over 9), on a **single host with no competing load — not production numbers**; T1→T6 is a **measurement, not a bound**, and is never merged with the composed lower bound. **The record's §6 non-claims are part of the grant**: **official exit criterion 9 remains UNMET** (no load test, the §6.2 envelope never driven, observed rate about **2 events/s**, **E-4 and E-9 open**); **no capacity evidence and no real network fault** — the live-transport set (TLS, DNS, socket reset, redirect following, A-9 T-5 egress) stays outstanding; **displayed context is captured only while a dashboard is open**, and a claim is a claim, never proof (AD-7 §8); **N-4 is only partly met** (the restart cause, not each recoverable cause); and **AD-9 §4.3's other reading of O-10 stays PROPOSED and is not adopted**. One **additive** migration and one owner-granted **`GRANT INSERT`** on `ContextClaim` are **authorized and disclosed** — **the same privilege gap stays open for 3.4-S's P-2 and P-4 tables** — and **no other privilege or schema change is covered**. **Milestone 3.6 is NOT authorized**, nor are 3.7, 3.5-L, 3.3-L or 3.4-L; 3.6-S's minimum prerequisites — 3.4-S reached (3.6 depends on 3.4-S, **not** 3.5-S), **AD-12** approved for 3.6's content with **§3.3's load modes still deferred**, an **approved AD-1 component view** for its components (the final AD-1 is unwritten), an **authorization of its own** before any code, **no automatic knowledge write** (Gate 2 and Gate 3 both CLOSED), and **ScrapeGraphAI still unapproved** — are in `docs/PHASE3_35S_EXIT.md` §9. **On 4 December 2026 the owner then granted the bounded Phase 3.6-S synthetic exit: 3.6-S is REACHED**, on the record `docs/PHASE3_36S_EXIT.md` v1.1 and the passing CI at commit `77b65a8` of `feature/phase3-target-b` — `tests`, `phase2-docker`, `phase3-oidc-smoke` and `phase3-observations` all green on **attempt 1** (20 check runs, 18 success, 2 skipped, 0 failures), `phase3-observations` **12/12**. 3.6-S's prerequisites were met first and the work was authorized by `docs/PHASE3_36S_AUTHORIZATION.md` v1.1 under owner decisions **D-1 to D-7**, then verified in `docs/PHASE3_36S_VERIFICATION.md`. **It is a milestone exit, not a gate**: **all four gates stay CLOSED**, operation is **synthetic-only** in the private environment (D-16), and the **D-24 defaults are unchanged** — `REVIEW_QUEUE` is **off by default**, so a default build mounts none of the three `/api/rt/v1/review/*` routes. What it delivers: the durable quarantine store (**P-4**, C-11), the human review queue with opaque reviewer references (**P-5**, **P-10**, C-12) and intake validation for `announcement` and `bank_holiday` only — **never `fx_rate`**, whose release from quarantine AD-12 §6.2 leaves **[OPEN]**. The flow was run end to end through **real Nginx** with the backend on **`cbdc_app`** (49 checks), and the three tables are append-only **by privilege** — `SELECT, INSERT` and nothing else, 43/43 live checks — with **`cbdc_retention` granted nothing**, so no role can erase a quarantined item or a decision. **D-2** is enforced structurally: the intake **refuses the `reviewer` role**, so self-review is impossible and **no waiver exists or is recorded** (AD11-D9 satisfied without its waiver clause; AD10-D19's no-waiver-path-in-code asserted at source level). **D-7**: **P-5 is the review audit record and a review decision writes NO Phase 2 `AuditLog` row** — contract §6.2's audit rule is a closed list of three record types and AD-10 §6 case (a) says no `AuditLog` row is involved. **D-6 option (i)**, synthetic 3.6-S only: a review approval, a refusal and a P-10 enrolment each write their `SecurityEvent` **in the same Prisma transaction** as the mutation, using `cbdc_app`'s **existing** INSERT privilege (AD-10 §6.1 mechanism **(b)**); a logging failure **rolls the mutation back and returns 503**, and **AD10-D14's option (c), the definer function, is PRESERVED as the approved future design** and is not implemented (E-5, E-12). Two migrations: `20261204160000` (the three tables and the `reviewer` enum value) and `20261204200000`, which **widens** the `SecurityEvent` action CHECK with `review_approved`, `review_refused` and `reviewer_enrolled` — a **schema change, not a privilege change**, a strict superset, and **explicitly ratified by the owner** with the exit. **The record's §6 non-claims and §7 limitations L-1 to L-8 are part of the grant**: synthetic-only and **real observed data must not be admitted** (**L-1**); **AD11-D5's privilege-level provenance separation is NOT implemented** — synthetic and observed are distinct **by query and a CHECK constraint, not by privilege**, as 3.4-S's L-5 records (**L-2**); **retention is unenforced** (**L-3**, owner **D-5**); the **OIDC review-session path is untested** and is carried as a **Phase 3.7 limitation** (**L-4**); the **second-reviewer rule and the quarantined-FX release workflow stay `[OPEN]`** (**L-5**); the intake **does not recompute** `payload_sha256` (**L-6**); a **deactivated reviewer cannot be re-enrolled** (**L-7**); and **AD-10's own catalogue gap stays open** — §6's Events row and AD11-D8's action set still do not list the case (a) mutations §6 case (a) demands events for (**L-8**). **Official exit criterion 9 remains UNMET** and there is **no capacity or latency evidence** for these routes. **No knowledge is written: Gate 2 stays CLOSED**, and **ScrapeGraphAI and C-13 stay unapproved**. One pre-existing test was corrected under its own authorization: `observationReplay.test.ts`'s **A1b** assumed `nextval` takes no XID, which is false — it assigns one exactly when it WAL-logs the sequence, so the parked writer pinned the watermark and the reader **correctly** withheld the row; the reservation now happens in a committed statement, **both original assertions stand verbatim, two preconditions are asserted rather than assumed, and no retry, tolerance window or skip was introduced**. **Milestone 3.7 is NOT authorized**, nor are 3.6-L, 3.5-L, 3.3-L or 3.4-L; 3.7's minimum prerequisites are in `docs/PHASE3_36S_EXIT.md` §11 — **3.2 content readiness** (met, on P-3; *not* its formal exit, which would deadlock), **AD-8** and **AD-11** approved as documents (both met, 3 December 2026), an **approved AD-1 component view** for C-16 and C-17 (met, AD-1 Part 2 v0.7 covers 3.2–3.7), and **an authorization of its own before any code, which is the ONLY outstanding one** — so 3.7 is **startable on the record but not started and not authorized to start**, and **criterion 9's load tests are 3.7's own deliverable**. The work stays on `feature/phase3-target-b`: **no PR, no `main` merge, no deployment**. The AD-6 **T-7** protected-path exception for the six Phase 3.2 files, and the owner-approved addition of `feature/phase3-target-b` to the push triggers of `tests.yml` and `phase2-docker.yml`, are recorded in `docs/PHASE3_T7_EXCEPTION.md`. **Milestone 3.2 is content-ready on that narrowing but has NOT exited**; **3.7 depends on 3.2's content readiness, not its formal exit**, and is **not started and not authorized to start**. **No code milestone (3.2–3.7) may begin before the AD-1 component view and that milestone's own required deliverables are approved. No gate has passed, and all four capability gates remain closed.** *(Updated 4 December 2026: **3.7-S is now AUTHORIZED and IN PROGRESS, and is NOT reached** — `docs/PHASE3_37S_AUTHORIZATION.md` **v1.1 GRANTED**, §7.1 recording the owner's decisions **Q-1 to Q-9**: slices **S1 → S3 → S2 → S4 → S5** approved, the synthetic **20/s sustained and 100/s burst** load modes authorized for 3.7-S only (**`peak_b` is not**), **TLS and HSTS deferred to 3.7-L** so **S6 is not implemented**, alerts as **rule definitions plus tests with no outbound delivery**, a **PostgreSQL-consistent backup and restore** needing **no privilege change**, an **OIDC test user mapped to the application's `reviewer` role under R8** with **no IdP-driven role authorization**, **loopback-only observability**, and the load tests in their **own manually triggered workflow, required before exit**; retention and the AD-10 catalogue gap stay out of scope. Progress, every measured figure and every limitation are in **`docs/PHASE3_37S_PROGRESS.md`**. **Official exit criterion 9 remains UNMET**: the 300 s soak and the drills have been run on a developer machine only, `phase3-load.yml` has **never been dispatched**, and the **burst reached 77 of AD-8 §6.2's 100 events/s** — a producer capacity finding, recorded as a failing assertion. New flags are **off by default**: `OBSERVABILITY` and `CBDC_INGESTION_LOAD_MODE`. **All four gates stay CLOSED**, nothing is published beyond host loopback, and **no privilege, role, trigger or schema change was made**.)*

Important distinctions:

- Stage 1E (Cognee) belongs to Major Phase 1.
- AMM-style slippage is a planned optional Phase 1 simulator extension.
- ScrapeGraphAI and live WebSocket feeds are planned for Major Phase 3.

The roadmap is a planning reference, not an instruction to
implement all future features immediately.

Always follow the current repository state, approved scope,
and docs/PROJECT_HANDOVER.md when performing implementation work.