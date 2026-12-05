# `phase3-observations` CI — timing, repeated work and failure causes

**Status: v1.1, 5 December 2026.** §1 to §3 are the analysis, unchanged. **§4's R-1, R-3, R-4 and
R-6 are now APPLIED**, and R-2 is applied in an **off-by-default** form, under the owner's
instruction of 5 December 2026; §6 records exactly what was changed and how each was validated.
**R-5 and R-7 remain advice**: both 300 s soaks are untouched. Prepared under **D-26**.

Evidence: GitHub Actions runs of `phase3-observations.yml` on `feature/phase3-target-b`, 4 and 5
December 2026 (the twenty most recent), with per-job and per-step timings from the API, and the job
graph read from the workflow file.

## 1. The shape of a green run

Reference run **47516322278**, commit `bac3c97`, **attempt 1, 12/12 success**.

| Figure | Value |
|---|---|
| **Wall clock** | **14.5 min** |
| **Job-minutes** (billed work) | **37.2** across **12 jobs** |
| Critical path | `acceptance-stack`, starting at +1.5 min and ending at +14.5 |

| Job | min | What dominates it |
|---|---|---|
| **AD-6 T-1, T-2, T-6, real SSE** (`acceptance-stack`) | **13.1** | **6.9 min = the 300 s T-6 soak**; 1.8 start the stack; 1.7 + 1.7 the two probe sets |
| **Browser acceptance** (`acceptance-browser`) | **11.3** | **6.2 min = the `@on` five-minute streaming test**; three stack builds; 0.5 tooling and Chromium |
| AD-6 T-7 gate (`regression-gate`) | 3.8 | **pure waiting** on `tests` and `phase2-docker` |
| Nginx streaming (P-7) | 2.1 | one stack start |
| Phase 3.4 handoff end to end | 1.7 | PostgreSQL service + the four integration files |
| web observation panel | 1.4 | `npm ci`, lint, types, 1 828 tests, build |
| 6 others | ≤ 0.8 each | unit, contracts, guards, compose invariants, isolation, backend module |

**Two 300 s soaks account for 13.1 of the 37.2 job-minutes — 35%.** They run in parallel, so they
cost about 7 min of wall clock, not 13.

## 2. Repeated work

### 2.1 The same images are built about seven times per run

`infra/scripts/p3_stack.py::build_commands` builds **six images** per stack — `backend`, its
`migrate` and `build` targets, `web`, `inference`, `ingestion` — with plain `docker build` and a
**per-project tag suffix**. Counting the builds in the reference run's logs:

| Job | Stacks built | Images |
|---|---|---|
| `runtime` (ingestion isolation) | — | 1 (`docker build services/ingestion`) |
| `phase34-handoff-e2e` | — | the backend image for the migration step |
| `acceptance-stack` | **2** (observations, then plain) | 6 + 5 |
| `acceptance-browser` | **3** (on, off, preview) | 6 + 6 + 5 |

**Nothing is shared between jobs.** Each job runs on a fresh runner; the workflow uses no
`docker/setup-buildx-action`, no `cache-from: type=gha`, no registry and no image artefact. Within
one job the local layer cache does help the second and third stack — only the `web` image genuinely
differs between flavours, by its `VITE_*` build arguments — but the first stack of every job starts
from nothing.

### 2.2 Tooling is reinstalled per job

Each job sets up Python or Node again; `acceptance-browser` **downloads Chromium, the headless
shell and FFmpeg on every run** (~30 s), and there is no `actions/cache` for the Playwright
browsers or for `e2e/node_modules`.

### 2.3 Documentation-only pushes run everything

The `paths` filter includes `e2e/**`, `infra/**`, `services/**`, `src/**`, `tests/**` — but a
commit that touches **only `docs/**`** does not match it, so it runs nothing, while a commit that
touches a doc **and** one of those paths runs the whole 12-job set including both real-stack jobs.
The T-7 and T-8 guards **do** read documents, so docs cannot simply be excluded.

### 2.4 Superseded runs

Four of the twenty most recent runs were **cancelled** by `concurrency: cancel-in-progress`, after
0.5 to 17 minutes of work. That is the correct behaviour for a rapid push sequence — eight pushes
were made on 5 December — but it cost roughly **20 job-minutes**, and it causes the failure in §3.1.

## 3. Why runs failed

Three failures and four cancellations in the twenty most recent runs. **None was an infrastructure
fault**, and only one was a flake.

### 3.1 A cancelled sibling run is counted as a failure — the one real CI defect

`infra/scripts/wait_for_workflows.py::judge` collects every required workflow whose
`conclusion != "success"` as a **failure**, and `cancelled` is such a conclusion. So when a second
push cancels the `tests` run of the previous commit, the earlier `phase3-observations` run fails at
the T-7 gate with `##[error]tests: cancelled` — a red run reporting nothing about the code.

**Observed on `e9c31e8`** (run 47511673242): the gate failed with `tests: cancelled`, while `tests`
was **success** on both later commits. This is a false negative in the gate, not a regression.

### 3.2 Genuine regressions found only by CI

| Commit | Job | Cause |
|---|---|---|
| `fd8acfd` | Phase 3.4 handoff e2e, **4 attempts** | `B9` broke under S2's provenance isolation: one replay reader can no longer read both families. A **real** failure, fixed in `3dc6ba7` |
| `e9c31e8` | Browser acceptance | `observations.spec.ts:79` asserted the panel title S4 removed |
| `d60189a` | Browser acceptance | `observations.spec.ts:157` asserted an unavailable row's **three** empty cells; S4 added a fourth column |

All three are **test-side debt from a change made in the same push**, and all three are reachable
locally: the first needs `DATABASE_URL` set for the backend integration suite, the other two need
`python e2e/p3_browser_acceptance.py --flavours on`. Neither runs by default in a developer loop,
which is why CI found them.

### 3.3 A known flake, already recorded

3.7-S's exit disclosed one: `observations.spec.ts`'s poll of at most 5 s for a stream-slot release,
green on the previous commit and on the rerun. It is unrelated to this analysis's commits and is
**not** re-diagnosed here.

## 4. Recommendations

Each is a proposal. **None is applied.** The order is by value per unit of risk.

| # | Change | Saving | What it must not break |
|---|---|---|---|
| **R-1** | **Stop counting `cancelled` as a failure** in `wait_for_workflows.py`. A cancellation means a newer run exists for that commit, so the gate should keep polling for the newest run of that workflow and fail only on a genuine `failure`, `timed_out` or `action_required` — or, if nothing newer appears within the grace window, report **pending**, not failure | Removes a whole class of false red runs | The gate must still **require a success**: a cancelled run must never be read as a pass. Fail closed if the window expires with no success |
| **R-2** | **Share the image build.** Either `docker/setup-buildx-action` with `cache-from/to: type=gha` on the six images, or one `images` job that builds them once, `docker save`s them and uploads an artefact the three consumers `docker load` | **4–6 job-minutes** and most of §2.1 | Every job must still run against **images built from this commit**. An artefact keyed by commit SHA is safer than a shared registry tag here, because a stale tag would silently test old code |
| **R-3** | **Cache Playwright and `e2e/node_modules`** with `actions/cache`, keyed on `e2e/package-lock.json` and the Playwright version | ~0.5 min per run | The browser version must stay pinned by the lockfile, or a cache hit could run a different Chromium than the lockfile names |
| **R-4** | **Gate the two real-stack jobs on a path filter inside the run** (a small `changes` job): skip `acceptance-stack` and `acceptance-browser` when a push touches no service, infra, contract or e2e path. Keep `guards`, `contracts`, the unit jobs and the T-7 gate always | **~24 job-minutes** on a documentation-only push | T-8's wording guard reads documents, so `guards` must **always** run. A skipped job must be reported as skipped, never as a pass, and the acceptance gate must treat "skipped because nothing it covers changed" explicitly |
| **R-5** | **Keep both 300 s soaks at 300 s**, but make the duration a `workflow_dispatch` input defaulting to 300 | nothing by default; it makes a focused rerun cheap | **The default must stay 300 s**: T-6's artefact-hash evidence and the five-minute streaming claim both depend on that length. A shortened soak must never be the value a merge or an exit record rests on |
| **R-6** | **Document the two local commands that would have caught §3.2** — the backend integration suite with `DATABASE_URL` set, and `p3_browser_acceptance.py --flavours on` — as a pre-push step for changes to observation code or panel copy | removes most red runs at source | Advice, not a substitute for CI |
| **R-7** | **Batch pushes.** Eight pushes in one day cost four cancelled runs | ~20 job-minutes | None; a working habit, not a control |

**Not recommended:** dropping either soak, merging the two real-stack jobs (they would serialize and
lengthen the critical path), reducing the browser flavours from three (each covers a different
build: panel on, panel off, preview), or caching Docker images across commits by a floating tag.

## 5. What this analysis does not claim

| # | Non-claim |
|---|---|
| **N-1** | **Nothing here was changed or measured by an experiment.** Every figure is read from runs that already happened; the savings in §4 are **estimates** |
| **N-2** | It covers **`phase3-observations` only**. `tests`, `phase2-docker`, `phase3-oidc-smoke` and `phase3-load` were not analysed, beyond the gate's dependency on the first two |
| **N-3** | **No coverage, security check or required test is proposed for removal.** R-4 skips two jobs only when nothing they cover changed, and R-1 makes the gate stricter about what counts as a pass, not looser |
| **N-4** | The §3.3 flake is **recorded, not diagnosed** |


## 6. What was applied, 5 December 2026

The owner's instruction: fix the cancelled-run handling, add safe path filtering, add commit-safe
caching, document and verify the local pre-push commands, and **preserve every test, security
check, required status and both 300 s soaks**. Nothing in the application changed, and 3.3-L was
not reopened.

### 6.1 R-1 — a superseded run is no longer a misleading failure

`infra/scripts/wait_for_workflows.py::judge` now reasons over **every** run of a workflow for the
commit, not only the newest:

| Observed | Verdict |
|---|---|
| any run completed `success` | **pass** — a rerun is how this project clears a flake, and it discloses it |
| otherwise a run queued or in progress | **pending** |
| otherwise `cancelled`, `stale` or `skipped` | **pending**, with the reason printed; the wait's own timeout turns it into a failure |
| otherwise `failure`, `timed_out`, `action_required`, `neutral` | **failure**, at once |

**A cancellation is never a pass.** `test_wait_for_workflows.py` (17 cases, new) asserts both
halves — not a pass *and* not a misleading failure — and that an endlessly cancelled workflow
**times out as a failure** rather than slipping through. One pre-existing assertion in
`test_assert_harness_log.py` encoded the old behaviour and was replaced with the new property and
the reason for the change.

### 6.2 R-4 — documentation-only pushes skip the two real-stack jobs

A new `changes` job decides, and **the rule has one implementation**:
`phase3_acceptance_gate.py::doc_only` — documentation is `docs/**`, a top-level `*.md`, or
`LICENSE`, and **anything else makes the stacks run**. It fails closed: an unreadable diff, a new
branch, a manual run or an empty change list all print `false`.

**The required acceptance gate uses the same function**, and accepts a `skipped` stack job **only**
under that rule — reading its copy from the **base** commit, so a pull request cannot loosen the
rule to excuse itself, exactly as the path filter is already protected. A skipped job is reported
as skipped, never as a pass.

| Preserved | How |
|---|---|
| **The guards always run** | `guards` (T-7 protected paths, T-8 wording) and `regression-gate` carry **no condition**, and a test asserts that only the two stack jobs may carry one, and only the doc-only one |
| A guard that did not run | still a **failure**, even on a documentation change (tested) |
| A stack job that **failed** | still a **failure**, documentation or not (tested for `failure`, `cancelled`, `timed_out`) |
| The run as a whole | must still have concluded `success` (tested) |

Validated against real history: the range `e0b61e5..3a7abd3` (the CI analysis document) prints
**`true`**; `0a7b0d9..138f312` (the S4 code commit) prints **`false`**; `workflow_dispatch` prints
**`false`**.

### 6.3 R-2 and R-3 — caching, commit-safe and off by default locally

* **R-2:** `p3_stack.py::cached_build` rewrites each `docker build` into
  `docker buildx build --load --cache-from/--cache-to type=gha,scope=p3s-<service>` **only when
  `P3_BUILD_CACHE=gha`**, which the two stack jobs set after `docker/setup-buildx-action`. A
  BuildKit cache entry is keyed by the **content** of the build context, not by a tag or a branch,
  so a hit can only return a layer this commit would have built itself. With the variable unset —
  every developer machine, every existing test — the commands are **byte-identical** to before, and
  a test asserts that.
* **R-3:** `actions/cache` for `~/.cache/ms-playwright`, keyed on `e2e/package-lock.json`, so a hit
  can only restore the Chromium that lockfile pins.

### 6.4 R-6 — the two local commands, documented and verified

Documented in `CLAUDE.md` under "Pre-push checks for observation and panel work". **Verified by
reproduction, not by assertion**: each pre-fix assertion was restored in turn and the documented
command was run against a real stack and a real browser.

| Failure | Reproduced locally | Same symptom as CI |
|---|---|---|
| `observations.spec.ts:79`, the removed panel title | **yes**, `--flavours on` | `expect(locator).toBeVisible() failed`, element not found |
| `observations.spec.ts:157`, the old column count | **yes**, `--flavours on --only "fresh, stale, unavailable"`, in **40 s** | the same one-element diff, `- Expected - 0 / + Received + 1` |

With the fixes in place the narrow command passes, and the full `--flavours on` run passed **8 of
8** on `bac3c97`.

**A finding about the command itself, which is why `--only` now exists.** Playwright stops a
flavour at its **first** failure, and on this machine the 300 s soak test fails on **sample count
alone** — **25 samples against the 50 it requires**, where CI gets 50 — so every later test is
hidden and `:157` could not be reached at all by the plain command. `p3_browser_acceptance.py`
gained `--only`, which narrows **inside** the flavour's own tag, so one flavour's tests can never
run against another's stack. The default behaviour is unchanged.

### 6.5 Expected saving

| Change | Expected | Confidence |
|---|---|---|
| R-4 on a documentation-only push | **~24 job-minutes**, and the wall clock drops from ~14.5 min to about 4 | **High** — the two jobs simply do not run |
| R-2 shared layer cache | **2–5 job-minutes** on a warm cache | **Low to medium** — within-job layer reuse already absorbs part of the repeat, and the first run after this change populates the cache rather than using it |
| R-3 Playwright cache | **~0.5 min** per browser job | Medium |
| R-1 | no time saved; it removes a class of **false red runs** | High |

**Unchanged:** both 300 s soaks, the three browser flavours, the twelve jobs' coverage, every
security check, and every required status.

## 7. What §6 does not claim

| # | Non-claim |
|---|---|
| **N-5** | **The savings are estimates.** The first run with these changes populates the Docker cache rather than reading it, so R-2's benefit appears from the **second** run onwards |
| **N-6** | **R-4 has not been exercised on a real documentation-only push yet.** It was validated locally against three real commit ranges and by the tests; the first live proof will be the next docs-only commit |
| **N-7** | **`type=gha` needs the Actions cache backend.** `P3_BUILD_CACHE` is unset everywhere else, so a local or a non-Actions run is unaffected; if the backend is unavailable in CI the build fails loudly rather than silently using a stale layer |
| **N-8** | **R-5 and R-7 are not applied.** The soak lengths are untouched, and push batching is a habit, not a control |
