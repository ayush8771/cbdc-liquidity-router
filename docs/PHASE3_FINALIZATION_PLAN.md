# Phase 3 Finalization Plan — Option B, a production-oriented research pilot with an authorized deployment

**Status: `[ANALYSIS AND BOUNDED PROPOSALS. Nothing here approves, authorizes,
activates, exposes or deploys anything.]` v1.1, 8 December 2026.**
Branch `release/option-b-finalization`; assessed against **`origin/main` =
`5e243ac`**.

> **v1.1 corrects v1.0 on four points of fact, and records the work since
> authorized.** (1) **Gate 3 is approved for TWO sources**, not one:
> `ecb.fx.reference` / `fx_rate` **and** `govuk.bank_holidays` /
> `bank_holiday`. (2) The GOV.UK **D-1 licensing decision is RESOLVED**
> (7 December), as **L-G1′**. (3) The exit-criteria tally is **10 MET, 1 PARTIAL,
> 1 NOT MET** — v1.0's summary line said 9/1/2, which contradicted its own
> table. (4) **Gate 2 was already decided APPROVED on 6 December 2026 and is
> NOT reapproved here**; **D-F0** is a documentation-reconciliation item, not an
> approval. **D-F1, D-F4 and D-F6 are implemented** under the owner's
> authorization of 8 December 2026, and **D-F8's documentation is prepared**.
**Prepared under D-26: no independent human review of this document exists, and
D-20 is NOT satisfied.**

This document does three things and nothing else: it **reconciles** the gate and
milestone record as it actually stands on `main`; it **separates** the remaining
work into what existing approvals already cover and what needs a new decision;
and it states the **bounded proposals** and the **exact decisions** required.

It **reopens no completed milestone**, lowers no exit criterion, moves no
threshold, and preserves every gate, default-off restriction,
independent-review requirement and recorded evidence figure.

Companion documents, created with this one:

- `PHASE3_RELEASE_READINESS.md` — the twelve official exit criteria, one row each.
- `PHASE3_INDEPENDENT_REVIEW_PACKAGES.md` — the packages a second person needs.

---

## 1. Reconciliation of the record on `main`

### 1.1 Integration

| Fact | Evidence |
|---|---|
| PR **#47** merged 7 December 2026, 19:20:34 UTC; `main` = **`5e243ac`** | `gh pr view 47`; `git log origin/main` |
| `git diff origin/main origin/feature/phase3-target-b` is **empty** | the merged tree and Target B are byte-identical, workflows included |
| **KP-1 integrated** | `data/knowledge/regulatory_facts.json`, `scripts/eval_memory_retrieval.py`, `docs/PHASE1_KP1_RESULTS.md` on `main` (PR #44, `528878e`) |
| **Target A integrated** | `services/ingestion/`, `infra/testing/a4_demo/` on `main` (PR #45, `244b64c`) |
| **Target B integrated** | `infra/ecb_fetch/`, `infra/govuk_fetch/` with its three evidence JSONs, `infra/compose.tls.yaml`, `services/backend/src/review/` on `main` (PR #47) |
| Working tree clean; **no open pull requests** | `git status`, `gh pr list` |

Consequence for the documents: statements of the form *"the work stays on
`feature/phase3-target-b`: no PR, no `main` merge"* — in `PHASE3_37L_EXIT.md`,
`PHASE3_36L_ACCEPTANCE_AND_APPROVAL.md` §status and the `CLAUDE.md` status
paragraph — were **true when written and are now superseded by the merge**.
They are history, not error. **No deployment follows from the merge.**

### 1.2 Gate history, as the records on `main` actually read

| Gate | The authoritative decision document on `main` | What it says |
|---|---|---|
| **Gate 1** — `ppo_projected` activation | `PHASE3_GATE1_APPROVAL.md` **v1.0** | **Prepared, NOT decided.** `G1-A`, `G1-B`, `G1-C` all `☐ not decided`. `G1-8` records that **D-19 and D-20 are unsatisfied**. Gate 1 has **not passed**; `approved_checkpoints.json` is `{"approved": []}` and `ppoProjected` is disabled |
| **Gate 2** — knowledge-layer writes | `PHASE1_GATE2_DECISION_RECORD.md` **v1.3** | **"GATE 2 STATUS: APPROVED."** Decided by the project owner **6 December 2026** under D-26, expressly accepting **L-1 to L-9**, **C-3.5 PARTLY MET**, and **D-20 unsatisfied**. Outcomes **O-1 to O-5** recorded; **O-2 confirms the approval authorizes no implementation** |
| **Gate 3** — per provider | **two** records: `PHASE3_GATE3_APPROVAL.md` **v1.0** and `PHASE3_GATE3_GOVUK_DECISION_PACK.md` **v1.2** | **APPROVED for TWO sources**, each one event type, **private development environment only**. **(1) `ecb.fx.reference`**, EUR/USD, `fx_rate`, `scheduled`, `real`, 5 December 2026; binding conditions **L-C1 to L-C5**, waivers **W-A** and **W-B**; `PHASE3_GATE3_DECISION_RECORD.md` v0.2 is marked **SUPERSEDED as a decision document** by it. **(2) `govuk.bank_holidays`**, `bank_holiday` only, `scheduled` at most one fetch per day, `real`, 6 December 2026 under **L-G1 to L-G8** and **W-1**, decisions **D-2 to D-11**; the endpoint is **`https://www.gov.uk/bank-holidays.json` and no other GOV.UK path**, keyless, OGL v3.0 |
| **Gate 4** — exposure beyond the private environment | `PHASE3_GATE4_DECISION_PACK.md` **v1.0**, prepared 8 December 2026 under **D-F8** | **CLOSED and UNDECIDED.** `G4-A` to `G4-D` all `☐`. Requires **E-8**, an external security review, which **D-26 §1.1** says solo approval cannot substitute for. **The pack cannot be approved by the owner** |

### 1.2.1 The GOV.UK D-1 licensing decision — RESOLVED

`PHASE3_GATE3_GOVUK_DECISION_PACK.md` v1.2 approved Gate 3 for
`govuk.bank_holidays` with **D-1 UNRESOLVED and display BLOCKED** by **L-G1**:
the OGL v3.0 attribution wording had not been verified from the licence text
itself, and §6.1's candidate string was *"externally sourced, not retrieved, and
not sufficient to unblock display"*.

**D-1 was RESOLVED on 7 December 2026**, on the owner's OGL evidence, as part of
the full 3.6-L grant (`PHASE3_36L_ACCEPTANCE_AND_APPROVAL.md` §2, item
**A-3 / W-5**). The condition became **L-G1′**: the observed payload is released
to an **authenticated reviewer** with the exact OGL attribution, the licence
link and the non-endorsement statement, **fail-closed** — and **dashboard
display of a GOV.UK value stays BLOCKED**. The dashboard path is untouched.

**What this does and does not unlock.** It unlocked the one thing full 3.6-L
needed: a real GOV.UK `bank_holiday` payload visible to a human reviewer, who
approved event `b3558ae7-b56e-58db-9a54-50c467518f6e` (New Year's Day,
2021-01-01, GB-EAW) and thereby wrote one real `KnowledgeUpdate` row. It does
**not** unlock GOV.UK display. **L-G8 is CLOSED** — corrected 8 December 2026:
this paragraph originally said the licence text was **UNREAD**, which was true
of the 6 December state and was superseded on 7 December, when the owner
supplied the official OGL v3.0 and GOV.UK terms PDFs, now archived under
`docs/phase3-evidence/d1_ogl/` and quoted verbatim in
`PHASE3_36L_D1_LICENSING_EVIDENCE.md` v1.1 (**D1-A/B/C** approved under D-26).
**Dashboard display stays BLOCKED** under L-G1′ regardless. Together with Gate 3's second approval this also removes the
blocker `PHASE3_36L_PREPARATION.md` recorded — that *"no approved provider can
supply an item the review queue would admit"*, since Gate 3 then covered
`fx_rate` only while the intake accepts `announcement` and `bank_holiday` only.
**That blocker is closed by the GOV.UK approval, not by a change to the
intake.**

### 1.3 The one governance conflict that must be resolved before anything else

Two owner records on `main` disagree about Gate 2:

- `PHASE1_GATE2_DECISION_RECORD.md` v1.3 (6 December): **"GATE 2 STATUS: APPROVED"**, with O-1 to O-5.
- `PHASE3_36L_ACCEPTANCE_AND_APPROVAL.md` v3.0 (7 December) and the `CLAUDE.md` status paragraph: **"Gates 1/2/4 stay CLOSED"**, Gate 2's four evidence items "met as evidence" but the gate not opened.

`PHASE3_GATE2_READINESS.md` (6 December) is a **third, now-stale** reading: it
records E2-1 as *"the base holds exactly one fact, and it is not a real one"*.
That was true of the pre-KP-1 tree. On `main` today
`data/knowledge/regulatory_facts.json` holds **five entries: four with
`verified: true`, `provenance_tag: "real_regulation"`, `rule_type:
"informational"`**, plus the original `project_assumption` transfer cap. E2-1
and E2-2 are therefore **met**, and **E2-4 (P5) is decided: No**.

This is not a cosmetic inconsistency. Scope §6 makes *"writing to the knowledge
layer from a Phase 3 pipeline"* a **Gate 2** capability, and full 3.6-L was
granted on a **completed knowledge write** — one `KnowledgeUpdate` row, written
by an authenticated reviewer's approval of GOV.UK event
`b3558ae7-b56e-58db-9a54-50c467518f6e`. Under the "Gate 2 APPROVED" reading
that write sat behind an open gate and a 3.6-L authorization, which is coherent.
Under the "Gate 2 CLOSED" reading a gated capability was exercised, which is
not.

**The reconciled position, which this plan adopts: Gate 2 is APPROVED, and was
approved on 6 December 2026.** `PHASE1_GATE2_DECISION_RECORD.md` v1.3 is a
dated, owner-decided, AD-13-shaped gate record and is the **only** document that
purports to *decide* the gate; the other two statements are carried-forward
boilerplate written after it, and `PHASE3_GATE2_READINESS.md` is a
**pre-decision readiness assessment on a pre-KP-1 tree**. The sequence is
coherent: Gate 2 opened the capability class on 6 December (**O-2**: *no
implementation is authorized*), the 3.6-L authorization then authorized the
implementation, and the reviewer-triggered write happened on 7 December.

**`D-F0` is therefore a documentation-reconciliation item, not an approval.**
Gate 2 is **not reapproved** by this plan or by any decision in it — it needs no
further approval, and seeking one would wrongly imply the 6 December decision
was incomplete.

### 1.4 Milestones reached — not reopened, listed only as the baseline

**Synthetic (S):** 3.3-S, 3.4-S, 3.5-S, 3.6-S, 3.7-S.
**Live (L):** 3.3-L, 3.4-L, 3.5-L, **3.6-L (full, granted and closed 7 December 2026)**, 3.7-L.
3.2 is **content-ready** on P-3 and has deliberately **not** formally exited; 3.7
does not depend on that exit.

Each is a **milestone exit, not a gate**. Every exit record's non-claims and
limitations are part of its grant and are carried forward unchanged here.

### 1.5 Post-merge CI on `main` — a real gap, now partly closed

| Observation | Detail |
|---|---|
| `phase2-stack` on `5e243ac` | **`startup_failure`**, run 47900209120, attempt 1. Not a test failure — the run never started. The workflow YAML is byte-identical to the tree that passed as a pull request, so the cause is GitHub-side, not a defect in the merged tree |
| `tests` and `phase2-docker` on `5e243ac` | **never triggered**, despite `main` being in both push branch lists. Their last `main` runs are on `244b64c` |
| The merged tree's actual validation | the **pull_request** runs on `29f0fc7`, the identical tree: `tests`, `phase2-docker`, `phase2-stack`, `phase2-integration`, `phase3-oidc-smoke`, `phase3-observations` — **6/6 success** |
| Re-dispatched under this plan | **four runs on `--ref main`. Three green, one FAILED:** `phase2-stack` **47902341276 success**, `phase2-docker` **47902350028 success**, `phase3-oidc-smoke` **47906830277 success**, `phase3-observations` **47906837826 FAILURE** — **11 of 12 jobs green**, and the one failure is the **AD-6 T-7 gate**, which **failed correctly**: its step *"Wait for the existing Phase 1 and 2 workflows"* timed out after about 15 minutes with `a required workflow never started for this commit: tests: not found yet`. Dispatching an existing workflow changes nothing and is ordinary verification |
| **RESOLVED on `032e145`** (PR #48's merge commit, 8 December 2026) | **`main` now has its own green CI record.** `tests` **47911893858 success**, `phase2-integration` **47911893683 success**, `phase2-docker` **47911893837 success**, and `phase3-observations` **47912070832 success — 13 of 13 jobs on attempt 1**, including the **AD-6 T-7 gate** that failed on `5e243ac`. `tests` and `phase2-integration` **auto-triggered on the push**, so the earlier miss was a **one-off GitHub failure** alongside the `startup_failure`, not a trigger misconfiguration. `phase2-stack` did not trigger (its path filter covers only its own workflow file, `.gitattributes` and `.nvmrc`), which T-7 treats as required-only-if-it-ran. **B-4 is closed.** No threshold, guard or gate was weakened to achieve it |
| **The deadlock this exposed** | The T-7 gate requires the Phase 1 and Phase 2 suites to have run **on the same commit**. `tests` never started on `5e243ac`, and until **D-F1 is on the default branch** it **cannot be dispatched there** — GitHub offers `workflow_dispatch` only from the default branch. **So `main`'s `phase3-observations` cannot go green until D-F1 merges.** This is not a defect in the merged tree: the identical tree passed all six workflows as a pull request on `29f0fc7`, and it passes again on PR #48 |
| **`tests.yml` and `phase2-integration.yml` had no `workflow_dispatch:`** | so the **mandatory Phase 1 + Phase 2 suite could not be re-run on `main` without a new commit**. **CLOSED by `D-F1`, implemented on this branch** — both now carry a `workflow_dispatch` trigger and nothing else changed |

**So: `main`'s content is validated; `main`'s own CI record is not.** For a
pilot with an authorized deployment this matters, because criterion 5 asks for
*tested and documented* procedures and a release tag should point at a commit
with its own green run.

---

## 2. Category 1 — implementable under existing approvals

Work that needs **no new decision**. Everything in this category is either
documentation, or the running of a workflow that already exists.

| # | Item | Authority | State |
|---|---|---|---|
| **C1.1** | Re-dispatch `phase2-stack` and `phase2-docker` on `main` | the workflows' own `workflow_dispatch` | **DONE**, 8 December 2026 (runs 47902341276, 47902350028) |
| **C1.2** | This finalization plan | no approval needed to analyse | **DONE** |
| **C1.3** | The twelve-criterion release-readiness checklist | criterion 11 requires status documents to say which exit each milestone has reached | **DONE** — `PHASE3_RELEASE_READINESS.md` |
| **C1.4** | The independent-review evidence packages | **E-1**, **E-8**, **D-19**, **D-20** and the Phase 2 OpenAPI approval all name a reviewer and none has a package to review | **DONE** — `PHASE3_INDEPENDENT_REVIEW_PACKAGES.md` |

### 2.1 Authorized and implemented, 8 December 2026

The owner authorized **bounded D-F1, D-F4 and D-F6 implementation, plus D-F8
documentation and review-package preparation only.** What that produced, all on
`release/option-b-finalization`:

| Item | Change | Verification |
|---|---|---|
| **D-F1** | `workflow_dispatch:` added to `.github/workflows/tests.yml` and `phase2-integration.yml`. The diff is **literally two trigger lines plus comments** — no job, step, test, threshold, path filter, branch list or baseline comparison touched | All nine workflows parse; triggers enumerated (`RESULT: OK`). `git diff -U0` against `main`, comments excluded, is exactly `+  workflow_dispatch:` twice |
| **D-F4** | **Documentation only.** New `PHASE3_AD10_THREAT_MODEL.md` **§6.2** catalogues the **seventeen** `SecurityEvent` `action` values the enforced CHECK constraint permits, including the three case (a) mutations; records that **`auth_failure` is emitted by no path** and that **`boundary` is the backend's intake class, not an `action` and not AD-5 §7.1's**; and records that §6.1 option (c), the definer function, is **not implemented**. A cross-reference note added under **AD11-D8**, which **stays provisional** | No code, migration, CHECK constraint, privilege, event, field or threshold changed. Closes the **descriptive** half of 3.6-S **L-8** |
| **D-F6** | New `.github/workflows/phase3-hardening.yml`: **`workflow_dispatch` only**, five check jobs (`tls`, `faults`, `egress`, `drills`, `restore`) plus a `summary` verdict job. Not a required check. Makes no provider request, uses no secret, exposes nothing | Parses; trigger set is `['workflow_dispatch']` alone. **Cannot run until it is on the default branch** — GitHub only offers `workflow_dispatch` from the default branch |

#### D-F6 corrections H-1 to H-6, authorized and implemented 8 December 2026

The first version of `phase3-hardening.yml` carried a blanket
`continue-on-error: true` on every job, which made the **run's overall
conclusion `success` even when every job failed** — a green check, citable as
evidence, that proved nothing. It is the same class of defect 3.7-L's own
six-pass review caught five times, and it is **worse than having no workflow**,
because it manufactures evidence. All six corrections are implemented on branch
`fix/phase3-hardening-evidence`.

| # | Correction | How it is held |
|---|---|---|
| **H-1** | **`continue-on-error` removed from every job**, and from every step. A failing check fails its job and the run. Isolation comes from the job graph — the five checks have no `needs:` between them, so one failing never stops another — never from masking | `test_no_job_carries_continue_on_error`, `test_no_step_carries_continue_on_error` |
| **H-2** | **The OpenSSL prerequisite fails closed.** A runner below 3.5 now **fails** the `tls` job with an explicit reason, instead of guarding the only substantive step so the job reported `success` with nothing asserted | `test_the_openssl_prerequisite_fails_closed`, which asserts both the `exit 1` and that the `p3_tls.py` step carries **no `if:`** |
| **H-3** | **A `summary` job**, `needs:` all five and `if: always()`, reports each check as **PASS**, **FAIL** or **`not selected`** and **fails the run unless every selected job is `success`**. A **skipped selected job is a FAILURE, never a pass** — an unexecuted check is not evidence. A selection that runs nothing is also not a pass. The judgement lives in `infra/scripts/hardening_summary.py` **so that it can be tested**, which YAML-embedded shell cannot be | 32 tests in `infra/scripts/tests/test_phase3_hardening.py`, including every bad result value, the all-jobs-failed case the old masking turned green, and fail-closed parsing of an unreadable result set |
| **H-4** | **Every check job uploads its captured output with `if: always()`**, so a **failing** run's evidence is preserved — run logs expire, artefacts are citable | `test_every_check_job_uploads_its_evidence_even_when_it_fails` |
| **H-5** | **Evidence limitations documented** in the workflow header **and printed into every run's `$GITHUB_STEP_SUMMARY`**: the figures of record stay 3.7-L's, a shared runner has unknown contention, **criterion 9's figures are 3.7-S's measured without TLS**, **TLS capacity and latency stay UNMEASURED**, **criterion 5 is NOT met** (Gate 4 and E-8), and **L-13 is only partly addressed** | `test_the_workflow_documents_its_evidence_limitations`, `test_the_rendered_summary_states_the_evidence_limitations` |
| **H-6** | **Every job pinned to `ubuntu-24.04`**, matching 22 of the repository's 32 jobs. A floating label makes security evidence non-reproducible, and the image version is exactly what changes OpenSSL and the TLS behaviour | `test_every_job_is_pinned_to_ubuntu_24_04` |

**The tests were mutation-checked, not merely run.** Four deliberate
regressions were applied to the workflow in turn and the suite **caught all
four**: re-adding `continue-on-error`, unpinning the runner, making the TLS step
conditional, and downgrading the OpenSSL failure to a warning. The file was
restored and verified byte-identical afterwards.

**No existing security assertion or safeguard was weakened.** The workflow still
promises, and a test asserts, that it is dispatch-only, not a required check,
makes no provider request, exposes nothing and activates no gated feature.

**Still true after the corrections:** `phase3-hardening` has **never run**. Until
it is on the default branch GitHub will not offer its dispatch, so its five
check jobs remain unproven — and per **H-5** a green run would not be release
evidence even once they pass.
| **D-F8** | **Documentation only:** `PHASE3_GATE4_DECISION_PACK.md` (prepared, `G4-A` to `G4-D` **undecided**, **not approvable by the owner**), `PHASE3_DEPLOYMENT_RUNBOOK.md` (private-stack bring-up, the three-step R-5, and the **Flag Activation Register**), and `PHASE3_OWNER_DECISIONS_OPTION_B.md` (consolidated **D-F2/3/5/7/9** recommendations) | No gate opened, no tag, no deployment, no flag activated |

**Protected paths (AD-6 T-7) untouched:** `git diff --name-only origin/main`
matches nothing under `src/`, `data/`, `outputs/` or `tests/`.
**No privilege, role, trigger, schema or migration change. No default changed.**

**Deliberately *not* done under existing approvals**, though each was
considered:

- **Editing `CLAUDE.md`, `PHASE3_GATE2_READINESS.md` or any `*_EXIT.md`.** They
  are owner records. The Gate 2 conflict (§1.3) is a **decision**, not an
  editorial slip, and writing either answer into those files would decide it.
- **Any code change.** Every candidate touches the recovery path, a CI trigger,
  a privilege, a schema or a default. None is authorized. See §3.
- **Re-running completed suites.** Backend 2 405, ingestion 1 695, Phase 1 193,
  `infra/scripts/tests` 683, the a4 demos, `phase3-load.yml`, the TLS, drill and
  egress checks — all green on their recorded commits and **not re-run**.

---

## 3. Category 2 — new owner decisions and bounded proposals

Each proposal is scoped to the smallest change that fully closes its item, with
the exact decision text needed. **None is implemented.** Ordered by whether the
pilot can be released without it.

### D-F0 — reconcile the documents to Gate 2's existing v1.3 decision *(documentation only)*

**Not an approval.** Gate 2 was **decided APPROVED on 6 December 2026**
(`PHASE1_GATE2_DECISION_RECORD.md` v1.3, outcomes **O-1 to O-5**, accepting
**L-1 to L-9**, **C-3.5 PARTLY MET** and **D-20 unsatisfied**). **Nothing
reapproves it.** What is needed is that three later or stale documents stop
contradicting it.

**Bounded proposal — three edits, no new decision:**

| File | Current text | Correction |
|---|---|---|
| `PHASE3_36L_ACCEPTANCE_AND_APPROVAL.md` (status block) | "Gates 1/2/4 stay CLOSED" | "**Gates 1 and 4 stay CLOSED; Gate 2 is APPROVED (6 December 2026) on its recorded terms**" |
| `CLAUDE.md` (Current phase status) | "Gate 2 is CLOSED … opening it is the owner's own record" | the same correction, with a pointer to `PHASE1_GATE2_DECISION_RECORD.md` v1.3 |
| `PHASE3_GATE2_READINESS.md` | E2-1 "exactly one fact, and it is not a real one"; E2-2 and E2-4 unmet | a **superseded** banner: the assessment predates KP-1; **E2-1, E2-2 and E2-4 are met** and the gate was decided on 6 December. **Do not restate the verdict** — the decision record carries it |

**Decision needed:** *"Approved: correct the three documents to match the
existing v1.3 Gate 2 decision. No gate is reapproved and no term of that
decision changes."*
**Why it matters:** scope §6 makes a knowledge write a **Gate 2** capability and
one was performed. A record that says the gate was closed at the time
manufactures a governance defect that did not occur.

### D-F1 — `workflow_dispatch` on `tests.yml` and `phase2-integration.yml` *(CI coverage)* — **AUTHORIZED AND IMPLEMENTED, 8 December 2026**

**Problem:** the two workflows carrying the **mandatory Phase 1 and Phase 2
suites** cannot be re-run on `main` without a commit, so a `startup_failure` or
a skipped trigger leaves no recoverable path to a green record on the release
commit.

**Bounded proposal:** add exactly

```yaml
  workflow_dispatch:
```

to the `on:` block of `.github/workflows/tests.yml` and
`.github/workflows/phase2-integration.yml`. **Nothing else:** no job, step,
matrix, path filter, branch list, requirement, threshold or baseline comparison
changes. It adds a manual trigger and removes nothing. The AD-6 **T-7**
protected-paths gate is untouched (workflows are not a protected path, and the
earlier trigger addition is precedented in `PHASE3_T7_EXCEPTION.md` §5).

**Decision needed:** *"Approved: add `workflow_dispatch` to `tests.yml` and
`phase2-integration.yml`, no other change."*
**Risk if refused:** `main`'s mandatory suites stay un-re-runnable; the
alternative is an empty commit on `main`, which is a worse record.

### D-F2 — `db_backup.py` privilege handling *(recovery; security-sensitive)*

> **Superseded by `PHASE3_OWNER_DECISIONS_OPTION_B.md` D-F2, which recommends
> option (ii), fail closed — not option (i). The Option B deployment objective
> makes a recovery step that depends on an operator reading three steps under
> incident pressure a gap to close, not one to accept.**

**Problem, measured not assumed:** `infra/scripts/db_backup.py:47-48` carries
`--no-privileges` in **both** `DUMP_ARGS` and `RESTORE_ARGS`, so `pg_restore`
recreates every table with **zero** grants.
`infra/scripts/restore_privileges_check.py` measured it: **32** `cbdc_app` table
grants before, **0** after, `verify-db-roles.mjs` → `RESULT: FAIL (28 mismatched
or not run)`.

**Already closed, and not reopened:** `PHASE3_AD8_BUDGETS.md` §8.3.1 (v0.9) now
documents R-5 as **three** steps — restore, re-apply the unchanged
`db-roles.sql` via `apply-db-roles.mjs`, then `verify-db-roles.mjs` **green
before restarting the services**. Criterion 5's privilege half is **MET** on
that documented procedure. `PHASE3_AD8_BUDGETS.md:690` states explicitly that
removing `--no-privileges` is **not authorized**.

**Three options, with a recommendation:**

| Option | Change | Effect |
|---|---|---|
| **(i) Keep as is** | none | The three-step R-5 stands. An operator who skips step 2 restores a database the application cannot read. **Recommended for the pilot** — the procedure is documented and tested, and the code is not the control |
| **(ii) Fail closed** | add a post-restore assertion to `db_backup.py` that refuses to report success until `verify-db-roles.mjs` is green | Makes step 3 unskippable. ~15 lines, one test. Touches the recovery path, so it needs this decision |
| **(iii) Drop `--no-privileges`** | remove it from both tuples | The dump would then **carry grants** and the restore **replay** them — a change to what a backup artefact contains and to who holds privileges after a restore. **Not recommended**: it makes the backup file privilege-bearing and conflicts with `--no-owner` on a cross-role restore |

**Decision needed:** *"R-5 stays a documented three-step procedure (option i)"*
— or an explicit authorization of (ii) with its test.

### D-F3 — Retention enforcement *(data lifecycle; security-sensitive)*

> **Superseded by `PHASE3_OWNER_DECISIONS_OPTION_B.md` D-F3: record the position
> now AND make enforcement a named Gate 4 prerequisite (N-8) rather than an
> accepted limitation.**

**State:** unenforced everywhere, by owner decision **D-5**. `cbdc_retention` is
**granted nothing**, deliberately, so no role can erase a quarantined item, a
review decision or an observation event. The append-only property is a
**control**, not an oversight.

**Bounded proposal:** do **not** implement deletion for the pilot. Instead
record a **written retention position** naming, per table family: the data class,
the retention period, the enforcement mechanism (*"none — append-only by
privilege"*), and the review date. Tables: `ObservationEvent` and its observed
view, `ObservationConsumerPosition`, `ObservationHandoffCursor`,
`ContextClaim`, the three 3.6-S quarantine/review/reviewer tables,
`KnowledgeUpdate`, `AuditLog`, `SecurityEvent`.

**Decision needed:** *"For the pilot, retention is unenforced and append-only by
privilege is the recorded position; `cbdc_retention` stays granted nothing."*
**Why this and not deletion:** granting any DELETE would weaken the only
database-level integrity control the project has, to solve a problem a research
pilot does not have.

### D-F4 — The AD-10 event-catalogue gap *(security documentation)* — **AUTHORIZED AND IMPLEMENTED, 8 December 2026**

**Problem, open since 3.6-S L-8 and restated in 3.7-L:** AD-10 §6's Events row
and AD11-D8's action set do **not** list the case-(a) mutations that §6 case (a)
itself demands events for; `boundary` is the backend's class, not AD-5 §7.1's;
and `auth_failure` appears in no path.

**Bounded proposal:** a **documentation-only** amendment to `AD-10` §6 and
AD-11's action set that lists the actions already emitted by the shipped code —
`review_approved`, `review_refused`, `reviewer_enrolled` and the `boundary`
class — and records `auth_failure` as **not emitted**, with the reason. **No
code, no migration, no CHECK-constraint change, no new event.** The
`SecurityEvent` action CHECK already permits the three review actions
(migration `20261204200000`, ratified).

**Decision needed:** *"Approved: amend AD-10 §6 and AD-11's action set to
describe the emitted set; documentation only."*

### D-F5 — Authentication on `/ready` *(hardening)*

> **Superseded by `PHASE3_OWNER_DECISIONS_OPTION_B.md` D-F5, which also answers
> G4-D now: neither `/metrics` nor `/ready` is served on the exposed origin.**

**State:** `/metrics` requires `OBSERVABILITY_TOKEN` (off by default, 32-char
floor, constant-time compare). **`/ready` is deliberately open**, so a token can
never block a restart.

**Recommendation: no change.** `/ready` is container-loopback only and nothing
is exposed (D-16). Revisit **only** as part of a Gate 4 package, where the
exposed surface is decided. **Decision needed:** *"`/ready` stays
unauthenticated inside the private environment; its exposure is a Gate 4
matter."*

### D-F6 — CI coverage of the TLS, live-fault and egress-service checks *(evidence durability)* — **AUTHORIZED AND IMPLEMENTED, 8 December 2026**

**Problem, 3.7-L L-13:** no workflow dispatches `e2e/p3_tls.py --tls`,
`infra/ecb_fetch/live_fault_check.py`, `egress-check-service`, `p3_drills.py
--tls` or `restore_privileges_check.py`. Every figure in 3.7-L is
**developer-machine evidence**, and `gen_tls_cert.sh` needs **OpenSSL ≥ 3.5**
(L-12), which a GitHub runner may not have.

**Bounded proposal:** one **new, manually dispatched** workflow
`phase3-hardening.yml` — `workflow_dispatch` only, never on push — with one job
per check, each **allowed to fail visibly** rather than gating any branch. It
adds no required check, touches no existing workflow, and gates nothing.
Precedent: `phase3-load.yml` is exactly this shape.

**Decision needed:** *"Approved: add a dispatch-only `phase3-hardening.yml`; no
existing workflow changes and it gates nothing."* Prerequisite to settle first:
whether the runner image provides OpenSSL ≥ 3.5, or the job installs it.

### D-F7 — Formal OpenAPI approval *(API contract; Phase 2's last M0 item)*

> **Superseded by `PHASE3_OWNER_DECISIONS_OPTION_B.md` D-F7, which recommends
> option (a), owner adoption as normative with disclosure — NOT option (b).
> A deployed pilot should not ship a machine-readable spec labelled "not
> normative".**

**State:** `contracts/openapi/app.v1.yaml` and `inference.v1.yaml` (both 0.4.0)
are **DRAFT and not independently normative**; `docs/PHASE2_API_CONTRACT.md`
**v0.4 is authoritative**, and `infra/scripts/check_contracts.py` enforces their
agreement in CI. Approval is assigned to **Dev A, B and C** — three people who
do not exist under D-26.

**Two options:**

| Option | Text |
|---|---|
| **(a)** | *"Under D-26 the OpenAPI files are **adopted as normative by the owner alone**, with the disclosure that no independent reviewer approved them; the contract stays authoritative where they differ."* |
| **(b)** | *"They stay **DRAFT** for the pilot; `PHASE2_API_CONTRACT.md` v0.4 remains the sole normative definition, and this is disclosed in the release notes."* |

**Recommendation: (b).** It is accurate, costs nothing, and the CI checker
already prevents drift. (a) buys a label the pilot does not need.
**Either way it is a release-note item, not a blocker.**

### D-F8 — Deployment preparation, without deploying *(release readiness)* — **DOCUMENTATION AUTHORIZED AND PREPARED, 8 December 2026**

**Hard constraint, not negotiable here:** any component reachable **outside the
private development environment** — shared staging, LAN, tunnels, public URLs, a
published metrics surface — is **Gate 4** (D-6, D-16), and Gate 4 requires
**E-8**, an external security review that **D-26 §1.1** forbids substituting
solo approval for. **No deployment can be authorized by the owner alone.**

**What can be prepared now, with no exposure:**

1. A **Gate 4 decision pack** in the AD-13 §3.1 template: the capability, the
   exact exposure surface, the evidence list, the waivers sought, the residual
   risks, and the **E-8 reviewer's scope of work**. Preparing a pack is not
   passing a gate — `PHASE3_GATE1_APPROVAL.md` is the precedent.
2. A **release candidate tag** on a `main` commit with its own green CI (needs
   **D-F1**), with no deployment attached.
3. A **deployment runbook** written against the existing private stack —
   `compose.yaml` + `compose.oidc.yaml` + `compose.tls.yaml`, the three-step R-5
   recovery, the drills R-1 to R-7, `OBSERVABILITY_TOKEN`, and the default-off
   flag inventory with the authorization each would need to flip.
4. The **flag activation register**: every gated or default-off flag, what
   turning it on would mean, and which decision authorizes it.

**Decision needed:** *"Approved: prepare the Gate 4 pack, a release-candidate
tag and a deployment runbook. No exposure, no deployment, no flag activation."*

### D-F9 — Gate 1 and the pilot's policy set *(activation)*

> **Superseded by `PHASE3_OWNER_DECISIONS_OPTION_B.md` D-F9: record Gate 1 as
> DECIDED-CLOSED, declining G1-A for this pilot. "Leave it undecided" fails
> exit criterion 10.**

**State:** Gate 1 prepared, undecided. `approved_checkpoints.json` is
`{"approved": []}`; no checkpoint is mounted; `ppoProjected` reports
`enabled: false, status: "experimental", checkpoint: null`; an analyst gets
`409 POLICY_DISABLED`.

**The fact that should drive the decision:** `ppo_projected` completion is
**identical to the waterfall's to four decimal places for every one of the six
checkpoints in every Stage 1F scenario**. The projection caps allocations at
capacity, so completion is set by feasibility, not by the learned policy; the
checkpoints differ only in reward, by ±0.007, inside Stage 1F's inconclusive
range.

**Three options:**

| Option | Consequence |
|---|---|
| **(i) Leave Gate 1 closed** | The pilot ships with `cheapest_feasible` and `liquidity_aware_waterfall` only. **Recommended.** Nothing user-facing is lost, and no claim about PPO is made |
| **(ii) Pass G1-A/B/C** | Needs **D-19** (Dev A + Dev C) and **D-20** — neither satisfiable under D-26. A solo pass is recordable but would be the pilot's weakest governance artefact |
| **(iii) Pass G1-A, defer G1-C** | Gate open, activation still unauthorized; `ppoProjected` stays disabled. Buys the record, not the capability |

**Decision needed:** one of the three. **If (i), say so in writing** — an
undecided gate and a decided-closed gate read very differently to an auditor.

---

## 4. Category 3 — independent reviews and external approvals that cannot be self-certified

These are the project's real wall. **No amount of implementation moves any of
them**, and `D-26 §1.1` forbids substituting the owner's approval.

| # | Requirement | Blocks | Package |
|---|---|---|---|
| **R-1** | **E-8 — external security review** | **Gate 4** → criterion 5's exposed half → **any deployment** | `PHASE3_INDEPENDENT_REVIEW_PACKAGES.md` §2 |
| **R-2** | **D-20 — a second reviewer** wherever the approver led the work | the credibility of **every** gate and milestone grant on record, including Gate 2, Gate 3, 3.6-L and 3.7-L | §3 |
| **R-3** | **E-1 — independent review of AD-2, AD-3, AD-4 Part 2, AD-7, AD-9, AD-10, AD-11, AD-13** | the architecture record's standing | §4 |
| **R-4** | **D-19 — Dev A + Dev C** review of checkpoint identity, hash, registry entry and UI wording | **Gate 1** (`G1-8`) | §5 |
| **R-5** | **Formal OpenAPI approval** by Dev A, B and C | Phase 2 **M0** | §6 — or **D-F7(b)**, which routes around it honestly |
| **R-6** | **E-14 `confirmed: false`** on a waived manual observation | nothing in the pilot — manual observations are **disabled** under D-26 | not needed; record as permanently out of scope while solo |

**The single highest-leverage action available to this project is finding one
competent second person.** R-1 and R-2 together gate deployment, criterion 5,
criterion 10's completeness and the standing of every grant already made.

---

## 5. Category 4 — mandatory release blockers, accepted limitations, optional research

### 5.1 Mandatory blockers for Option B

A production-oriented research pilot **with an authorized deployment** cannot be
released until all five are closed.

| # | Blocker | Closable by | Est. |
|---|---|---|---|
| **B-1** | **E-8 external security review** → **Gate 4** | a second person only | external |
| **B-2** | **Gate 4 decision record** (criterion 10) | prepared now (**D-F8**), decided after B-1 | days |
| **B-3** | **Criterion 5's exposed half** — security, auditing, monitoring and deployment *tested and documented for the exposed pilot* | after B-1 and B-2 | days |
| **B-4** | **A release commit with its own green CI** | **D-F1 is implemented**; dispatch `tests` and `phase2-integration` on the release commit and record the run ids | hours |
| **B-5** | **The three documents reconciled to Gate 2's existing v1.3 decision** (**D-F0**) — *not* a reapproval | the owner, now | minutes |
| **B-6** | **Gate 1 decided**, even if the decision is to keep it closed — exit criterion 10 (**D-F9**) | the owner, now | minutes |
| **B-7** | **N-3**, a real HSTS max-age for the exposed origin, and **N-4 / E-2**, B-4 and **T-13** positively tested | Gate 4 **prerequisites**, not waivers | days |

**Not blockers:** `ppo_projected` activation — the pilot ships without it, and
**the decision to keep Gate 1 closed is what criterion 10 needs**, so B-6 is a
blocker while the activation is not; `/ready` and `/metrics` (**D-F5**, answered
and not exposed). **Retention is only not a blocker before Gate 4** — see
**D-F3** part 2, where it becomes prerequisite N-8.

### 5.2 Accepted limitations — carried into the release, not fixed

Each is already part of a granted exit. They are listed so the release notes can
carry them, **not** so they can be reopened.

| Limitation | Source |
|---|---|
| **Two** approved sources, **one event type each** — `ecb.fx.reference` / `fx_rate` and `govuk.bank_holidays` / `bank_holiday` — and **two** real values captured: EUR/USD **1.0801** (published 2026-12-04, displayed) and one GOV.UK bank holiday (reviewer-approved, **display BLOCKED** under L-G1′) | `PHASE3_GATE3_APPROVAL.md`; `PHASE3_GATE3_GOVUK_DECISION_PACK.md`; 3.3-L N-3; 3.6-L |
| ~~**L-G8** — the OGL v3.0 licence text itself is UNREAD~~ **CLOSED, 7 December 2026.** The official OGL v3.0 and GOV.UK terms PDFs are archived in-repo (`docs/phase3-evidence/d1_ogl/`, SHA-256 `d4ad33ee…fdd32` and `91e26415…54e0b`) and the attribution wording is quoted from them verbatim. **This row is no longer a carried limitation** | `PHASE3_36L_D1_LICENSING_EVIDENCE.md` v1.1 |
| **GOV.UK dashboard display stays BLOCKED** (**L-G1′**); the payload reaches an authenticated reviewer only, fail-closed | 3.6-L |
| Delivery is **at-least-once with an idempotent effect**, never exactly-once | 3.4-S L-1; 3.4-L |
| **P-12** — the handoff drains ≤ 100 events/pass at 1 pass/s, so **no drain headroom** at the 100/s burst; the 12 000 bound would be reached in ~2 minutes of sustained burst (**S-2** pre-acceptance loss) | 3.7-S |
| **AD11-D5** — privilege-level provenance isolation closed for **`ObservationEvent` only**; elsewhere synthetic and observed are separated **by query and a CHECK constraint, not by privilege**. **Real observed data must not be admitted** on those paths | 3.4-S L-5; 3.5-S; 3.7-S; 3.3-L N-9 |
| Same-family **cursor interference accepted** (row-level security not authorized); `cbdc_app` has held that capability since 3.7-S | 3.4-L L-1 |
| **Distribution is in-process and not wired into the running service** — no production code constructs a replay reader | 3.4-L |
| **`fx_rate` quarantine release is `[OPEN]`** (AD-12 §6.2); no release workflow exists | 3.6-S L-5; 3.3-L N-11 |
| **BL-5** — three alert windows (Q-1 15 min, F-1 24 h, L-1/L-2 5 min) **cannot be covered by any test** | 3.7-S L-A2; 3.7-L |
| **No capacity or latency evidence under TLS**; criterion 9's figures were measured **without** TLS | 3.7-L |
| **L-N3** — a labelling defect in `e2e/p3_load.py`: its producer-rate check prints the **target**, so no figure may be read from its label | 3.7-S |
| **Retention unenforced**; append-only by privilege | D-5 |
| **AD-10 catalogue gap**; `boundary` is the backend's class; `auth_failure` in no path | 3.6-S L-8; 3.7-L |
| **AD-9 has no display state for "closed, not failing"** — the adapter has one and reports it; nothing renders it | 3.3-L N-5 |
| **`le_24h` is a mislabel** for a 3-day-late publication (an AD-2 metric contract, unauthorized to change) | 3.4-L |
| The late horizon is keyed on **one literal `source_id`**, so a second real source would inherit 24 h | 3.4-L |
| **`positionKeyFor` orphans** any observed position row written by an earlier build | 3.4-L |
| **L-13** — none of the TLS/fault/egress/restore checks runs in CI; all are developer-machine evidence. **L-12** — `gen_tls_cert.sh` needs OpenSSL ≥ 3.5 | 3.7-L |
| **HSTS `max-age=60`**, no `includeSubDomains`, no `preload` — deliberately short because `127.0.0.1` is shared (**BL-7**) | 3.7-L |
| The **TLS hop collapses AD10-D7's per-IP `limit_req` zones** to one bucket; the backend's per-user limit is the real control | 3.7-L |
| **Phase 1:** PPO is **not** shown to beat the liquidity-aware waterfall on reward and is **not** liquidity-aware on its own; data, liquidity and congestion are **synthetic**, all ending **2025-09-30**; reward weights are **λ = 1.0 placeholders**; the environment's reward accounting is flawed under liquidity shortage | STAGE1D/1F results |
| **Gate 2's own terms:** L-1 to L-9, **C-3.5 PARTLY MET**, both evaluation sets spent, **no PHL/ARE/MEX/GBR fact**, the EU **EUR 1 000** threshold never read, **Cognee loses to the deterministic floor and never abstains** | `PHASE1_GATE2_DECISION_RECORD.md` |
| **D-20 unsatisfied on every grant**; no independent human review exists anywhere | D-26 |

### 5.3 Optional research — none started, none blocking

1. **Independent out-of-time data** past 2025-09-30. The one limitation that undermines every Phase 1 claim.
2. **Reward accounting fix** — unrouted is computed as requested − executed, hiding never-requested amounts; inflates waterfall and projected-PPO reward by up to **0.036** at −50% liquidity, larger than most policy differences.
3. **Reward-weight calibration** — rankings flip at λ_latency = 2.
4. **Learned capacity awareness**, or formal adoption of the projection as policy (**G1-2**).
5. **Calibrated, historically grounded stress scenarios** (currently uniform multipliers).
6. **Row-level security** to close 3.4-L L-1.
7. ~~**A second Gate 3 source** — a candidate only, licence unverified~~ **Superseded, corrected 8 December 2026:** `https://www.gov.uk/bank-holidays.json` was **approved by Gate 3 on 6 December 2026** and its **licence is verified from the official text** (**L-G8 CLOSED**, `PHASE3_36L_D1_LICENSING_EVIDENCE.md` v1.1). Still true: GOV.UK calls it an **unsupported API**, coverage runs 1–2 years ahead so an uncovered year must stay a refusal, and **display remains BLOCKED** under **L-G1′**. A **third** source is the open research item.
8. **ScrapeGraphAI / C-13** — unapproved.
9. **AMM-style slippage** simulator extension.
10. **PHL / ARE / MEX / GBR knowledge coverage** (Gate 2 **O-4**, deferred; **L-1** stands).

---

## 6. Recommended execution order

**Phase 0 — DONE, 8 December 2026 (§2.1)**

0. **D-F1**, **D-F4** and **D-F6** implemented on `release/option-b-finalization`; **D-F8**'s three documents prepared; four CI workflows re-dispatched on `main` and green. Verification in §2.1.

**Phase A — the five consolidated decisions, free, today (minutes)**

Each has recommended text ready to record in `PHASE3_OWNER_DECISIONS_OPTION_B.md`.

1. **D-F0** — reconcile the three documents to Gate 2's **existing** v1.3 decision. **Not a reapproval.** Everything else in the record reads correctly afterwards.
2. **D-F9** — **record Gate 1 as DECIDED-CLOSED.** This closes one of exit criterion 10's two open gates and costs nothing user-facing, because `ppo_projected` completion is identical to the waterfall's to four decimals on all six checkpoints.
3. **D-F7** — **option (a)**, adopt both OpenAPI files as normative with the D-26 disclosure. Closes **Phase 2 M0**.
4. **D-F3** — record the retention position **and** make enforcement Gate 4 prerequisite **N-8**. Do not accept it as a limitation.
5. **D-F5** — record that neither `/metrics` nor `/ready` is served on the exposed origin, answering **G4-D** in advance.
6. **D-F2** — authorize **option (ii)**, fail closed, so R-5's step 2 cannot be skipped silently. This is the only Phase A item that implies code.

**Phase B — the one remaining small change, plus CI (hours)**

7. Merge this branch's PR, then **dispatch `tests` and `phase2-integration` on the merge commit** and record the run ids. Closes **B-4**. (`phase3-hardening.yml` also only becomes dispatchable once it is on the default branch.)
8. Implement **D-F2 (ii)** if authorized: ~15 lines in `db_backup.py` plus one test asserting both the refusal and the success path.
9. Dispatch `phase3-hardening` once, to turn 3.7-L's developer-machine figures into runner evidence. Expect the `tls` job to skip if the runner's OpenSSL is older than 3.5 — that is the designed behaviour, not a failure.

**Phase C — prepare, without deploying (days)**

10. Close Gate 4 prerequisites **N-3** (a real HSTS max-age for the exposed origin) and **N-4 / E-2** (B-4 and **T-13** positively tested, AD-10 §3.6 stages 1 to 4). **Prerequisites, not waivers.**
11. Draft the release notes carrying §5.2's accepted limitations, the OpenAPI status and the **D-20 unsatisfied** disclosure.
12. Send the review packages: **R-1 (E-8)** and **R-2 (D-20)** first; **R-3**, **R-4**, **R-5** behind them.

**Phase D — blocked on a second person (external)**

13. **E-8** external security review → **G4-A** → criterion 5's exposed half → an **authorized deployment**. A release tag belongs here, not earlier.
14. **D-20** second-reviewer coverage of the existing grants, retrospectively. This does not invalidate them; it upgrades them.

**Phase E — optional research**, in the order §5.3 1 → 2 → 3.

**Do not do**, under any reading of the current record: expose anything beyond
the private environment; activate a gated feature; flip a default-off flag;
grant a privilege; change a schema, trigger or role; make a provider request;
deploy; or re-run a completed milestone's evidence to "refresh" it.

---

## 7. What this document does not claim

- It **approves nothing**. Every `D-F` item is a proposal awaiting a decision.
- It **produces no new evidence**. Every figure cited is from a recorded run on a named commit; nothing was measured for this document except the git and CI state in §1.
- It **passes no gate**, reaches no milestone, and changes no exit criterion.
- It is **not an independent review**: prepared under **D-26**, **D-20 unsatisfied**.
