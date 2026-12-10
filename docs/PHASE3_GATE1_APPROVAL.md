# Gate 1 — PPO approval: decision pack

**10 December 2026 scope update.** The owner superseded D-F9 for controlled experimental use in the private academic demo. The pinned seed42 / entropy000 checkpoint passed hash, model-load, and projected inference checks in an unpublished container. Served activation is available through the opt-in private demo launcher after preflight. The authorized T-7 checkpoint serializer correction passed live routing and comparison verification. The default registry stays empty. The earlier closed decision and D-19/D-20 findings below remain historical evidence. See the [current decision and demo instructions](PRIVATE_ACADEMIC_DEMO.md#decision-record).

**Status: `[DECIDED — CLOSED. On 8 December 2026 the project owner recorded
D-F9: Gate 1 is DECIDED-CLOSED for this pilot. G1-A is DECLINED, which makes
G1-B and G1-C moot; `ppo_projected` stays DISABLED and
services/inference/config/approved_checkpoints.json stays {"approved": []}.
This is a DECISION, not a deferral, and it satisfies official exit criterion 10
for Gate 1. Future activation is preserved and needs a FRESH G1-A decision AND
the separate G1-C activation authorization, neither of which this grants.]`
v1.1, 8 December 2026.** Decided under **D-26**: **no independent human review
exists, and D-20 is NOT satisfied.** **Gate 1 has not passed, and nothing in
this document activates anything.**

> **The owner's decision, 8 December 2026 — D-F9, recorded verbatim.**
>
> *"Gate 1 is DECIDED-CLOSED for this pilot. Keep PPO disabled; preserve future
> activation through separate G1 approvals."*
>
> **The determining fact**, from §1 to §5 of this pack and Stage 1F:
> **`ppo_projected` completion is identical to the liquidity-aware waterfall's
> to four decimal places, for every one of the six checkpoints, in every
> scenario.** The inference-time capacity projection caps allocations at
> capacity, so completion is set by feasibility and not by the learned policy;
> the checkpoints differ only in reward, by ±0.007, inside Stage 1F's
> inconclusive range. **The gate therefore unlocks no measurable user-facing
> benefit.** Also on the record: **D-19 is unsatisfied** (no Dev A / Dev C
> technical review) and **D-20 is unsatisfied**; **no waiver was sought or
> granted**; and the pilot ships with `cheapest_feasible` and
> `liquidity_aware_waterfall` only.
>
> **Verified on the tree at the time of the decision:**
> `services/inference/config/approved_checkpoints.json` is `{"approved": []}`,
> no checkpoint is mounted, `GET /api/v1/meta` reports
> `enabled: false, status: "experimental", checkpoint: null`, an analyst
> receives **409 `POLICY_DISABLED`** and a viewer **403**.
>
> **What is preserved.** Nothing about the checkpoints, their hashes or this
> pack's evidence is withdrawn: all six SHA-256s remain as recorded, and
> re-opening the gate later needs a **fresh G1-A** decision **and** the separate
> **G1-C** activation authorization. **D-19 would still have to be satisfied
> first** (**G1-8**).

**What Gate 1 blocks** (`PHASE3_SCOPE.md` §5): activating `ppo_projected` on any
served path — enabling it, mounting a checkpoint for it, or showing its results
on a live dashboard. It does **not** block the real-time path, the baselines,
dashboard work or offline Phase 1 evaluation (**D-3**).

**No new evidence was produced for this pack.** Every figure is from the Stage
1F run `outputs/backtests/stage1f_backtest_20261102_023545/`, which
`docs/STAGE1F_RESULTS.md` records as authoritative. No training, tuning,
evaluation or test run was performed, and no code changed.

## 1. The candidates, and their identity verified now

The candidates are the **six Stage 1F multi-seed checkpoints** (seeds 42 / 123 /
2026 × `ENTROPY_COEF` 0.0 / 0.005), each selected on **validation only**
(`leakage_report.json`: `checkpoint_selection = best validation mean reward`).

Every recorded SHA-256 was **re-computed from the file on disk today and
matches**. Each file is **641,173 bytes** and is tracked in git.

| Label | SHA-256 | Identity |
|---|---|---|
| `seed42_entropy000` | `3502639c1884e15d54dd115fba370d81234776b884433baf6fa8f60b8e07c48f` | **MATCH** |
| `seed42_entropy005` | `6e813f763e662028bd37352759fe2b77041b06370fcf2b6950ac2dc7897598bf` | **MATCH** |
| `seed123_entropy000` | `9a57f635b8d048de4af9857deae1ceb26fff4e2816381fb1f50af95cf6d406b5` | **MATCH** |
| `seed123_entropy005` | `228761c97c21715f6afb84c14cfd71ce3111a5fc339bc0b13208d3dc41b25196` | **MATCH** |
| `seed2026_entropy000` | `10a38dc26e6bb954cc020786e835a7d4be28586bcb722e19e9717fa30b28a423` | **MATCH** |
| `seed2026_entropy005` | `65c6a739405d8281f4457977c13b3a323081d73f9d96a89a08008b6686644875` | **MATCH** |

Run provenance: `git_head 59e6d9af`, `data_verified_unchanged: true`,
`training_performed: false`, `tuning_performed: false`. The run's working tree
was **dirty** in four untracked paths — `outputs/backtests/`,
`run_stage1f_backtest.py`, `src/backtesting/`, `tests/test_stage1f.py` — i.e.
the backtest code itself, which was new at the time; `provenance.json` records a
SHA-256 per source file.

## 2. The Stage 1F results, per checkpoint

Amount-based completion on the 1,460-transaction evaluation set (the union of
the three synthetic holdouts, deduplicated), for **`ppo_projected`**:

| Checkpoint | baseline | −30% liq | −50% liq | congestion ×2 | outage | combined | mean reward − waterfall | raw-PPO outage completion |
|---|---|---|---|---|---|---|---|---|
| `seed42_entropy000` | 0.9966 | 0.9240 | 0.8808 | 0.9966 | 0.9651 | 0.9240 | **+0.0073** | 0.0610 |
| `seed42_entropy005` | 0.9966 | 0.9240 | 0.8808 | 0.9966 | 0.9651 | 0.9240 | +0.0066 | 0.0616 |
| `seed123_entropy000` | 0.9966 | 0.9240 | 0.8808 | 0.9966 | 0.9651 | 0.9240 | −0.0034 | 0.4116 |
| `seed123_entropy005` | 0.9966 | 0.9240 | 0.8808 | 0.9966 | 0.9651 | 0.9240 | −0.0001 | 0.1411 |
| `seed2026_entropy000` | 0.9966 | 0.9240 | 0.8808 | 0.9966 | 0.9651 | 0.9240 | +0.0005 | 0.1267 |
| `seed2026_entropy005` | 0.9966 | 0.9240 | 0.8808 | 0.9966 | 0.9651 | 0.9240 | −0.0007 | 0.1308 |

**The first thing to read from that table: projected completion is identical to
the waterfall's, to four decimals, for every checkpoint in every scenario.** The
projection caps each allocation at the venue's capacity, so completion is set by
feasibility and not by the learned policy. The checkpoints differ only in
reward, by **±0.007** — well inside Stage 1F's own inconclusive range.

From `docs/STAGE1F_RESULTS.md`, unchanged and part of this pack:

- **The projection is what makes PPO capacity-aware**: +4.6 points of completion
  at baseline [+2.5, +6.9] and up to **+81 points** under the outage, all
  significant (Holm p < 0.001, 6 of 6 checkpoints).
- **PPO is not shown to be better than the waterfall on reward.** Projected
  minus waterfall is **+0.0017 [−0.013, +0.016]** at baseline — inconclusive,
  and inconclusive in five of six scenarios. The one significant gain, under the
  outage, is **+0.0046 [+0.0005, +0.0092]** (Holm p 0.042); it is small and
  **disappears when latency is weighted at 0.5**.
- **Raw PPO is materially worse**: significantly worse than the waterfall at
  −50% liquidity (−0.024) and under the outage (−0.236), where its completion
  averages **15.6%** (6.1–41.2%) against 96.5% projected.
- **Rankings depend on the placeholder weights**: at λ_latency = 2, even
  cheapest-feasible scores highest under congestion stress.

## 3. The recommendation

**Recommended: `seed42_entropy000`.**

| Path (repo-relative, POSIX, as the registry requires) | `outputs/experiments/stage1d_entropy_multiseed_20261101_180551/seed42/entropy000/ppo_checkpoint.pt` |
|---|---|
| SHA-256 | `3502639c1884e15d54dd115fba370d81234776b884433baf6fa8f60b8e07c48f` |
| Training seed / entropy | 42 / **0.0**, which is the project default (`ENTROPY_COEF = 0.0`; 0.005 is kept for comparison only) |
| Selection | validation mean reward 0.8954 at epoch 4, on 100 validation transactions |
| Stage 1F evidence | §2 above; `metrics_per_checkpoint.csv` |

Why this one, in order of weight:

1. **Seed 42 and entropy 0.0 are the documented defaults.** The Stage 1D
   multi-seed comparison found **no consistent benefit** from 0.005 (mean reward
   difference −0.0007 ± 0.0014), and the default was set to 0.0 on that
   evidence. Choosing the default needs no new argument.
2. **It is the best-characterised checkpoint.** The Stage 1F
   policy-insensitivity diagnostic was run on this one, so what the learned
   policy actually does — a nearly fixed allocation, share to the cheapest venue
   moving 0.006 as its liquidity fell tenfold — is measured for the artifact
   being approved rather than inferred from a sibling.
3. **It has the most favourable reward difference** of the six (+0.0073 mean
   against the waterfall). **This is the weakest of the three reasons and should
   not carry the decision**: see the selection caveat below.

**Selection caveat, stated plainly.** Picking the highest-scoring checkpoint on
Stage 1F figures is **selection on an evaluation set that has already been
examined** — the three holdouts are no longer untouched, and no independent
out-of-time data exists. Reasons 1 and 2 do not depend on the Stage 1F ranking,
and they point at the same artifact, which is why the recommendation stands
without reason 3. A reader who discounts reason 3 entirely should reach the same
answer.

**What is NOT recommended: `seed123_entropy000`**, despite its raw PPO
completing 41% under the outage against seed 42's 6%. Raw PPO is never served
(**D-10**), so that figure describes an artifact no path will run; its projected
behaviour is identical and its reward difference is the worst of the six.

## 4. The served artifact: `ppo_projected`, never raw PPO

- **D-10:** if Gate 1 passes, Phase 3 serves **`ppo_projected` only**, never raw
  PPO, and the **waterfall stays the default**.
- The gate is enforced in code, not by convention:
  `services/inference/cbdc_inference/checkpoints.py` enables `ppo_projected`
  only when `CBDC_PPO_CHECKPOINT_ID` names an entry in
  `services/inference/config/approved_checkpoints.json` **and** the file at that
  entry's path has **exactly** the recorded SHA-256. Engine workers must
  re-verify the hash themselves. **There is no gate for raw PPO because raw PPO
  is never served.**
- **Current state, verified:** `approved_checkpoints.json` is `{"approved": []}`
  — **empty**. No checkpoint is mounted, `ppoProjected` is **disabled**, and
  **this pack leaves all three exactly as they are.**
- The projection is an **inference-time capped-simplex correction applied after
  the policy** (`src/training/capacity_projection.py`), not learned behaviour.
  Whether it is formally adopted as part of the policy is an **open Phase 1
  item**; `PHASE3_SCOPE.md` §5 allows Gate 1 to pass with `ppo_projected`
  labelled **experimental** while that stays open.

## 5. Permitted UI claims, if Gate 1 passes

From `PHASE3_SCOPE.md` §4.2, which governs the wording. These are the limits,
not suggestions.

**Permitted**
- `ppo_projected` offered as an **experimental** policy, **never the default**;
  the waterfall stays the default.
- Component metrics **side by side** — completion, executed and unrouted
  amounts, fees, latency per route — as in Phase 2's comparison view.
- Any reward shown uses **Stage 1F's amount-based accounting** and says so.
- Any composite score shown is labelled **"placeholder weights"**.
- Routing output labelled as **research output**, from **simulated** conditions.

**Forbidden**
- Any claim that **PPO is liquidity-aware** or that **PPO beats the waterfall**.
  Neither is supported, and Stage 1F says the reward comparison is inconclusive.
- Serving or displaying **raw PPO** anywhere (**D-10**).
- Single-score **"best route"** or **"optimal"** language, and any policy ranking
  by composite score.
- Any display, ranking or alert based on the **environment's** reward or unrouted
  figures.
- Any claim that routing quality **holds under current or live conditions**, or
  that routing is **resilient to real market shocks** (the stress scenarios are
  uniform multipliers). Live observations are **not** engine inputs (**D-9**,
  **D-15**).
- Any **production reliance** on the output.

Honest phrasing for the capability actually demonstrated: *"a capacity
projection applied after the learned policy brings its completion up to the
waterfall's level; the reward difference is inconclusive."*

## 6. What passing Gate 1 would still leave undone

| # | Open |
|---|---|
| **G1-1** | **Activation is a separate, unauthorized step.** Passing the gate authorizes nothing by itself: writing the registry entry, mounting the checkpoint and enabling the flag need their own authorization, and `ppoProjected` stays disabled until then |
| **G1-2** | **Formal adoption of the projection** stays an open Phase 1 item; `ppo_projected` would be labelled **experimental** |
| **G1-3** | **No independent out-of-time data** exists (all data ends 2025-09-30), so no claim about current conditions is available at any time |
| **G1-4** | **Reward weights are λ = 1.0 placeholders**, and rankings change with them |
| **G1-5** | **Reward accounting is flawed** under liquidity shortage; only amount-based figures may be shown |
| **G1-6** | **The insensitivity diagnostic covers one checkpoint** and 100 transactions |
| **G1-7** | **Decision latency is not a Gate 1 claim.** The Stage 1F batched figures (≈0.9–2.0 ms per decision on an RTX 3050) were not measured on the serving path, and **exit criterion 9's evidence is 3.7-S's** |
| **G1-8** | **D-19's technical review is not satisfied, and neither is D-20.** Gate 1 calls for Dev A and Dev C to review checkpoint identity, hash, registry entry and UI wording, and D-20 requires at least one reviewer other than the approver when the approver leads the work. **No independent human review of this pack exists** (**D-26**), and the hash and registry checks here are **mechanical — a mechanical check is not human review** |
| **G1-9** | **Gates 2 and 4 are unaffected and stay CLOSED**; Gate 3 stays approved for the one ECB source |

## 7. The decision

| # | To be decided | Owner decision |
|---|---|---|
| **G1-A** | **Gate 1 PASSES** for the single checkpoint `seed42_entropy000`, SHA-256 `3502639c…c48f`, on §1 to §5's evidence and subject to §6 | ☒ **DECLINED, 8 December 2026 (D-F9).** The gate is **DECIDED-CLOSED** for this pilot: no measurable user-facing benefit, **D-19 and D-20 unsatisfied**, no waiver sought |
| **G1-B** | The permitted and forbidden UI wording of §5 is adopted as the limit for `ppo_projected` | ☒ **MOOT** while G1-A is declined — there is no `ppo_projected` surface to word. §5's wording limits stay recorded and would bind a future G1-A; **G4-C separately adopts research-only wording for the whole pilot** |
| **G1-C** | Activation — the registry entry, mounting the checkpoint and enabling the flag — needs **its own authorization** and is **not** granted by G1-A | ☒ **MOOT, and the requirement is preserved**: activation needs its own authorization *in addition to* a fresh G1-A. **Nothing is activated** |

**Until G1-A is recorded, Gate 1 has not passed**, `approved_checkpoints.json`
stays empty, no checkpoint is mounted, and `ppoProjected` stays disabled.
