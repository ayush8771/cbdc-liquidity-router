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
- **GATE 2 IS APPROVED — the project's first gate to pass.** The owner decided it on **6 December 2026** under **D-26**, on `docs/PHASE1_GATE2_DECISION_RECORD.md` **v1.3**, with the KP-3/KP-4 evidence committed under **O-3** as **`2e090c0`** (not pushed), **expressly accepting limitations L-1 to L-9**, including that **C-3.5 is PARTLY MET** and that **D-20 is NOT satisfied — no independent human review exists**. It is **not a clean bill**: C-3.2, C-3.3 and C-3.4 **failed when first measured**, both evaluation sets are **spent**, there is **no PHL/ARE/MEX/GBR fact**, the **EU EUR 1 000 threshold was never read**, and **Cognee loses to the deterministic floor**. **O-2: no implementation is authorized** — a knowledge write may not be built without its own authorization, and **3.6-L remains blocked**. **O-4: the missing jurisdiction coverage is deferred.** **O-5: Cognee remains explanation-and-audit only**, so Gate 2 is **not** a quality endorsement of it. Gate 2 governs **knowledge-layer updates only** (scope §5 **D-4**); **Gates 1 and 4 stay CLOSED** and Gate 3 stays approved for one source and one event type. - **KP-4 (6 December 2026) closed the last failed retrieval criterion** — `docs/PHASE1_KP4_RESULTS.md`. **C-3.4 now PASSES** on a **fresh frozen validation set** (24 queries, 12 abstention) whose labels were **written and staged before the measurement, though staging proves nothing — no commit exists, so the ordering rests on the session record, not the repository**: precision@1 **0.917**, recall@3 **0.917**, groundedness **1.0**, **abstention accuracy 1.00 (12/12)** — all four C-3 criteria met, **with no threshold lowered and no query label moved**. The mechanism is **conservative jurisdiction-aware abstention**: if a query names a jurisdiction no fact mentions, the retriever abstains. **Coverage is read from the corpus, not declared** — today exactly `{EU, IND, USA}` — and a property test adds an in-memory Philippine fact and asserts Philippine queries become answerable **with no code change**, so it is a data rule, not a blocklist. The one frozen-set miss is reported, not special-cased: a question about **provenance metadata** rather than a regulation. **Disclosed: BOTH evaluation sets are spent, and they are not interchangeable** — the original held-out split is **EXPOSED** (five measurements; **two of the three fixes were designed after reading its per-query failures**) and is now only a **regression check**, while the frozen set was the primary evidence and is itself now used once. **C-3.5 is PARTLY MET, not met**: no parameter was fitted on held-out and no label moved, but information flowed from held-out failures into the code, and the frozen set is staged rather than committed. A further retrieval claim needs a set written by someone who has not seen these results. **D-20 is NOT satisfied and is disclosed in every record, and per the decision record §7 it is NOT a Gate 2 blocker**: D-26 §1.1 names the external security review as the one thing solo approval cannot substitute for, **and names it for Gate 4**; Gate 2's evidence list is four documents and measurements with independent review not among them. **No waiver is claimed and no mechanical check is offered as a substitute.** **Still blocked:** **PHL/ARE/MEX/GBR coverage** (eighteen primary-source attempts refused; GBR→PHL, the corridor of every diagnosed PPO failure, still has no real fact), the **EU EUR 1 000 threshold** (never read), and **Cognee is not fit for reliance** on this base — it never abstains. **KP-3 and KP-4 are STAGED AND UNCOMMITTED**: two `git commit` attempts were refused by the environment's permission classifier and no workaround was attempted; **O-3** asks for authorization. `python -m pytest tests/` → **226 passed, 9 warnings**.
- **KP-3 (6 December 2026, same branch) is authoritative in `docs/PHASE1_KP3_RESULTS.md`; the Gate 2 approval path is `docs/PHASE1_GATE2_APPROVAL_PATH.md`. Criteria were NOT changed and no query label was moved.** **C-3.2 and C-3.3 now PASS** on the held-out split — precision@1 and recall@3 **0.923** each, up from 0.846 — after two **tokenizer** fixes, not threshold changes: grouped numerals (`500,000.00` tokenised to `500/000/00`, so the query `500000` could never match the cap fact) and conservative plural folding (`deposits` vs `deposit`). A third defect was in my own new code: the cents regex reached the file with a literal **backspace byte** where `` was intended, so it never matched; fixed, and the tree scanned for other control characters. **C-3.4 still FAILS at 0.60, and the cause is now proved to be COVERAGE, not ranking**: both wrong abstentions are questions about the **Philippines** and the **UAE**, jurisdictions with no fact, and **twelve** primary-source attempts for those two have now been refused (403/404 across BSP, AMLC, Official Gazette, CBUAE rulebook). **No fact was invented and no label moved.** Closing it needs **the owner to supply a readable primary document**. **The first real Cognee measurement in this project exists, and the lexical floor WINS**: Cognee **1.4.2** (the version already pinned in `requirements.txt` and `requirements-lock.txt`) was installed into an **isolated scratch venv outside the repository** with local Ollama — **the suite's interpreter and the requirements files were untouched** — and on the held-out split it scored precision@1 **0.692**, recall@3 **0.846**, groundedness **1.0** and **abstention accuracy 0.00**, against the floor's 0.923 / 0.923 / 1.0 / 0.60. **Cognee never abstains**: it returned chunks for all five queries whose correct answer is 'no applicable fact', including one about bridge liquidity, which is simulator state and not a regulatory fact. A first live figure of 0.231 was a **harness defect of mine** — `ground()` returns a sorted SET, so top-1 measured the alphabet; rank now comes from the per-result order, `ground()` itself was not changed, and the superseded artefact is kept. **The held-out split has now been measured four times and is no longer unseen** (the fixes were identified from its failure list): no parameter was re-tuned, both fixes were validated on `dev`, and a genuinely fresh set written by someone else is needed before the next retrieval claim. **Gate 2 can be approved under D-26 without waiving anything**: Gate 4 has a named precondition only a second person can satisfy (the external security review, D-26 §1.1), **Gate 2 does not** — its evidence list is four documents and measurements, and D-20 is a process rule D-26 already records, in advance, as not satisfiable and not claimed. The remaining steps are the owner's: a Gate 2 decision record stating that explicitly, then the decision. **Gate 2 is still CLOSED and nothing automated approves it.**
- **KP-2 (6 December 2026) extended KP-1 on this branch and is authoritative in `docs/PHASE1_KP2_RESULTS.md`, judged against criteria fixed BEFORE measurement in `docs/PHASE1_KP2_PASS_CRITERIA.md`.** Five facts now: the frozen cap plus **four** real cited ones (RBI LRS A.1; 31 CFR 1010.410(e); **31 CFR 1010.311's $10,000** currency-transaction threshold, new; Regulation (EU) 2023/1113 Article 40). **Three of the five retrieval criteria FAILED on the held-out split and are reported as failures, not retuned**: precision@1 **0.846** and recall@3 **0.846** against a 0.90 target, and **abstention accuracy 0.60** against 0.80. The useful finding is that the abstention failures are questions about **jurisdictions the base has no fact for** (Philippines, UAE), so the remedy is **coverage, not ranking**. Groundedness is **1.0** on both splits and both retrievers, now measured over citing queries only. **GBR→PHL and ARE→MEX still have no real regulatory fact**, asserted by a test: five primary sources stayed unreadable (Official Gazette 403, BSP MORB over the 10 MB fetch limit, AMLC 404, `legislation.gov.uk` an empty 202 on five URLs, and EUR-Lex now an empty 202 at every offset, so the **EU EUR 1 000 threshold has still never been read**). **Cognee's retrieval quality is still unmeasured**: the `cognee` package is **not installed** (Ollama and the documented models are present), so only the adapter's grounding contract was measured, through the real `ground()`. New: a **read-only** freshness check (`scripts/check_knowledge_freshness.py`) with optional `source_checked_on` and `review_interval_days` fields, where a future date is **UNKNOWN and fails**; and **knowledge cannot be a PPO input** is now mechanically enforced by an **AST walk** asserting nothing in `src/envs`, `src/training` or `src/models` imports the memory layer. **An adversarial review found eight genuine defects, all fixed with regression tests, five of them checks that reported well while proving little** (`docs/PHASE1_KP2_RESULTS.md` §6.1). **The one that matters most: `StaticMemoryProvider.legacy_constraints()` applied its undated-only guard to EVERY fact, so a dated `informational` fact raised `NotImplementedError` out of the `CBDCLiquidityEnv` constructor** — P5 held for outcomes but **not for availability**. The guard is now scoped to `FEASIBILITY_RULE_TYPES`; a dated or corridor-scoped **cap** is still refused, and a test asserts the environment still builds and all 360 decisions are unchanged. **Gate 2's four evidence items are met as evidence and Gate 2 stays CLOSED. D-20 independent human review CANNOT be completed automatically and is the one blocker no further automated work can close.**
- **No longer deferred (6 December 2026, KP-1):** the knowledge base is populated with **three** real, cited, `verified: true` facts (RBI LRS paragraph A.1; 31 CFR 1010.410(e); Regulation (EU) 2023/1113 Article 40) and a **retrieval-quality measurement exists** (`scripts/eval_memory_retrieval.py`, 22 labelled queries: precision@1 1.0, recall@3 1.0, groundedness 1.0, **abstention accuracy 0.6** — the lexical floor over-answers, recorded as a finding and not tuned away). **P5 is DECIDED: No** — a knowledge update never affects routing feasibility, enforced structurally by the new non-feasibility `informational` rule type, which `StaticMemoryProvider._decide` does not read, and proved over a 360-decision differential grid. `docs/PHASE1_KP1_RESULTS.md` is authoritative, with limitations **L-1 to L-9**: only three facts, **none for GBR→PHL or ARE→MEX**, the EU **EUR 1 000** threshold deliberately absent because EUR-Lex truncated before the article, FATF (403), BSP MORFXT (unparseable PDF) and UK legislation.gov.uk (empty 202) all dropped unread, and **Cognee itself was not measured**. **Gate 2's four evidence items are now all met as evidence, and Gate 2 is still CLOSED** — opening it is the owner's own record, and **D-20 stays unsatisfiable under D-26**. **No automated knowledge write exists or may be built.** **ECB TARGET closing days is accepted as the K-4 candidate only** for a second Gate 3 decision; **K-5 is pending**, the A-7 allowlist is unchanged at one host, **no ECB request was made**, and **3.6-L stays unauthorized and not started**.

## Long-Term Project Roadmap

Refer to `docs/FUTURE_PHASES_ROADMAP.md` for the complete
three-phase product architecture and long-term vision.

The three major phases are:

1. Major Phase 1 — Offline AI/RL Foundation
   - Internal stages 1A–1F.
2. Major Phase 2 — Full-Stack Web Orchestration.
3. Major Phase 3 — Real-Time Streaming & Production.

Current phase status (27 November 2026):

- **Phase 2** is integrated and merged into `main` (PR #14, merge commit `28da68f`). All 11 CI check runs passed on that commit, and integration sign-off is recorded. This is not production readiness. The OpenAPI files remain DRAFT (`docs/PHASE2_API_CONTRACT.md` v0.4 is normative), `ppoProjected` stays disabled, and the open items in `docs/PHASE2_STATUS.md` remain open.
- **Phase 3** is in milestone **3.1** (architecture), with **D-24**, the bounded **3.3-A** synthetic adapter layer and the bounded **3.3-S** A-4 fault-injection work ("Target A") **implemented, merged and feature-complete on `feature/phase3-platform`** (PR #42, merge commit `549907b`, all reported CI check runs passed) — **not on `main`**, which is still at the Phase 2 state. Target A is **synthetic-only and local-only**: no provider, credential, transport, egress or network, `usage: display_only` on every envelope, the D-24 generator still the service default, and no registry record selecting the A-4 adapter. The scope and authorization records are `docs/PHASE3_SCOPE.md` §2.2.4, `docs/PHASE3_33A_AUTHORIZATION.md` v1.3, `docs/PHASE3_MILESTONE_3_1_PLAN.md` and, for A-4, `docs/PHASE3_A4_INTERFACE.md`. On **26 November 2026** the owner confirmed the **AD-1 §4 placement** (AD-1 Part 2 v0.7, satisfying **D-22**), extended **AD-4 v0.2** to milestone 3.3, approved **AD-5 v0.8** and **AD-12 v0.4** (Part A; Part B and the load modes deferred), partially approved **AD-8** (synthetic rows only), and approved the bounded **3.3-A** scope, exclusions and acceptance criteria. On **27 November 2026** the owner **granted AD4P2-Q2 for Phase 3.3-A only**, which authorizes criterion 8's "one active generator configuration per `source_id`" clause on the registry-selected synthetic adapter path; **AD-4 Part 2 is still not approved as a document** and the **C-1 derivation is unchanged**. **That record authorizes no further implementation**: it covers criterion 8's clause on the registry-selected synthetic adapter path only, and the implemented Target A work stays within the bounded 3.3-A and 3.3-S authorizations already granted. Still unapproved: AD-2, AD-3, AD-4 Part 2, AD-6 Part 2, AD-7, AD-9, AD-10, AD-11, AD-13 and AD-8 as a whole, so **F-5 stays provisional and exit criterion 9 is unmet**. **No code milestone (3.2–3.7) may begin before the AD-1 component view and that milestone's own required deliverables are approved. No gate has passed, and all four capability gates remain closed.**

Important distinctions:

- Stage 1E (Cognee) belongs to Major Phase 1.
- AMM-style slippage is a planned optional Phase 1 simulator extension.
- ScrapeGraphAI and live WebSocket feeds are planned for Major Phase 3.

The roadmap is a planning reference, not an instruction to
implement all future features immediately.

Always follow the current repository state, approved scope,
and docs/PROJECT_HANDOVER.md when performing implementation work.