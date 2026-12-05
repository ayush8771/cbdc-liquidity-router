# Gate 1 — the D-19 / D-20 human-review handoff

**Status: `[PREPARED — awaiting human review]`. v1.0, 6 December 2026.**
Companion to `docs/PHASE3_GATE1_APPROVAL.md` v1.0, whose **G1-8** records the
outstanding item: *"D-19's technical review is not satisfied, and neither is
D-20 … a mechanical check is not human review."*

This document exists so that review can be done by a person, in one sitting,
without reconstructing the context. **It produces no new evidence and makes no
new claim.** It decides nothing: **G1-A, G1-B and G1-C stay undecided** and
**Gate 1 stays CLOSED**.

## 1. What is being reviewed

The activation of **one** checkpoint for the experimental `ppoProjected`
policy, and nothing else.

| Item | Value |
|---|---|
| Candidate | `seed42_entropy000` |
| SHA-256 | `3502639c1884e15d54dd115fba370d81234776b884433baf6fa8f60b8e07c48f` |
| Registry today | `services/inference/config/approved_checkpoints.json` = `{"approved": []}` |
| Served policy | `ppo_projected` only — **never raw PPO** (**D-10**) |
| State today | **disabled**; activation needs **its own authorization** even if the gate passes (**G1-C**) |

## 2. Why a mechanical check is not enough

The pack's hash table was re-computed from disk and matches for all six
checkpoints. That proves the **files did not change**. It cannot establish any
of the following, each of which is a judgement:

1. **That this checkpoint is the right one.** All six are interchangeable on
   the figure that matters: **`ppo_projected` completion is identical to the
   waterfall's to four decimals for every checkpoint in every scenario**,
   because the projection caps allocations at capacity, so completion is set by
   feasibility and not by the learned policy. The checkpoints differ only in
   reward, by ±0.007, inside Stage 1F's **inconclusive** range.
2. **That the recommendation's weakest reason is disclosed, not relied on.**
   `seed42_entropy000`'s better reward difference (**+0.0073** mean against the
   waterfall) is **selection on an already-examined evaluation set**. The pack
   says so. A reviewer must decide whether the pack's ordering of reasons —
   project defaults first, the diagnostic checkpoint second, the reward
   difference last and labelled — is honest or is a rationalisation.
3. **That the UI wording cannot be read as a claim the evidence does not
   support.** This is the part no test can check.

## 3. The reviewer's checklist

Each row is a question with a yes/no answer and room for a reason. **A "no"
anywhere is a reason to refuse the gate, not to adjust the pack.**

### 3.1 Identity and registry (Dev A role)

| # | Check | How |
|---|---|---|
| A-1 | The recommended checkpoint's file hash matches the pack | `Get-FileHash` on the checkpoint, compared with §1 above |
| A-2 | The file is tracked in git at the recorded `git_head 59e6d9af`, and the run that produced it declares `training_performed: false` and `data_verified_unchanged: true` | the run manifest in `outputs/backtests/stage1f_backtest_20261102_023545/` |
| A-3 | `approved_checkpoints.json` is still `{"approved": []}`, so nothing was activated by preparing the pack | read the file |
| A-4 | No other checkpoint is mounted, referenced by a service, or reachable from a running configuration | grep the Compose files and the inference service config |
| A-5 | The served policy is `ppo_projected`; **no path serves raw PPO** (**D-10**) | read §4 of the approval pack against the inference service |

### 3.2 Evidence and interpretation (second reviewer, D-20)

| # | Check |
|---|---|
| B-1 | The pack's completion figures are Stage 1F's, unmodified, and **no training, tuning or evaluation was run** to produce it |
| B-2 | The pack states that **completion is identical across all six checkpoints** and does not present the choice as a performance decision |
| B-3 | The reward difference is labelled as **selection on an already-examined set** and is the **weakest** stated reason |
| B-4 | The pack does **not** claim PPO beats the waterfall, and does **not** claim PPO is liquidity-aware on its own |
| B-5 | The **amount-based** reward is labelled as such, and the **placeholder λ weights** are labelled as placeholders |
| B-6 | The environment's **reward-accounting flaw under liquidity shortage** is disclosed where a reader of the figures would need it |

### 3.3 UI wording (both reviewers)

| # | Check |
|---|---|
| C-1 | Every permitted string is marked **experimental** and is **never the default** |
| C-2 | No **"best route"**, no **"optimal"**, no claim of production reliance |
| C-3 | No wording implies the policy responds to liquidity by itself — the **projection** is what caps allocations, and it is a correction applied **after** the policy, not learned behaviour |
| C-4 | The forbidden list of §4.2 of the scope is reproduced in the pack and nothing in the UI contradicts it |

## 4. What this handoff does not do

* It does **not** satisfy **D-19** or **D-20**. Under **D-26** the owner is the
  sole reviewer and approver, so **D-20's second-reviewer rule is not
  satisfiable in this project as it stands** and is **not claimed**. Satisfying
  it needs a person who is not the approver to complete §3.2 and §3.3 and sign.
* It does **not** re-run or re-derive anything. Every figure is the Stage 1F
  run `outputs/backtests/stage1f_backtest_20261102_023545/`.
* It does **not** authorize activation. **G1-C** stands: activation needs its
  own authorization even if the gate passes.
* It leaves **G1-1 to G1-9 open**, **D-20 unsatisfied** and **Gates 1, 2 and 4
  CLOSED**.

## 5. Sign-off

| Role | Name | Date | Outcome |
|---|---|---|---|
| Technical review (D-19, Dev A role) | ☐ | | ☐ pass ☐ refuse |
| Second reviewer (D-20) | ☐ | | ☐ pass ☐ refuse |

Until both rows are completed by people, **G1-8 remains open** and the pack's
decisions stay undecided.
