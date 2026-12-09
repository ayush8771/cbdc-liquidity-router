# Phase 3 D-24 acceptance: CI integration and evidence limits

**Status:** Stage 7 deliverable (Dev D), 26 November 2026. **Not committed or run in CI yet.** The workflow is `.github/workflows/phase3-observations.yml`; the harnesses are `e2e/p3_*.py`, `infra/scripts/p3_stack.py` and `infra/testing/fault_ingestion/`.
**Approved by the project owner, Ayush, relayed through the Dev D Stage 7 instruction** (no separate approval document exists in the repository): T-6 as a 300-second event soak with before/after artefact hashes and routing non-interference verification; T-8 over `services/web/src` and the 10 documents of §3. The T-6 duration is not stated in AD-6 v0.2, so this approval is the only source of the 300 s figure. It is a relayed approval, not a quoted one.
This document approves nothing else. It claims the D-24 slice only (AD-6 v0.2, scope v1.4); it is not production readiness and it passes no gate.

## 1. CI jobs

The seven earlier jobs are unchanged. Four are added. All run on `ubuntu-24.04`, use no secret, and place no pull-request text in a command.

| Job | Covers | Needs | Timeout | Estimated run |
|---|---|---|---|---|
| `guards` | AD-6 T-7 protected paths, T-8 wording, and the harnesses' own tests (with the negative controls) | none | 20 min | 0.9 min |
| `regression-gate` | AD-6 T-7: the existing `tests` and `phase2-*` workflows passed on the same commit | `guards` | 75 min | 3.3 min (waited for the Phase 2 full-stack job, then failed on it) |
| `acceptance-stack` | T-6, T-1, T-2, real SSE, fault recovery, limits, restart and graceful shutdown | `contracts`, `backend-observations`, `web-observations` | 90 min | 13.1 min |
| `acceptance-browser` | Browser: panel on, off and preview | `contracts`, `web-observations` | 90 min | 11.2 min |

**Runtimes are measured**, from the first CI run of this workflow (PR #24, commit `bd085e6`, GitHub-hosted runners, one run each): the figures in the last column are job durations, including the 300 s soaks and stack builds. They are one sample, not an average, and a cold cache or a busier runner will lengthen them; the timeouts stay at 20, 75 and 90 minutes. An earlier local estimate of about 40 and 30 minutes for the two acceptance jobs was too high.

**No redundant builds or soaks.** `acceptance-stack` builds two stacks (observations with the test-only fake ingestion, and the plain Phase 2 stack, the T-1 baseline) and runs everything on them in this order: T-6 (the 300 s soak and the fault phases, with the T-1 requests before and after), then T-1/T-2, then the probe phases that stop or restart the backend (`auth,quiet,limits,restart,sigterm`). The stream probe's own soak and fault phases are the ones inside T-6, so they are not run twice. The browser job builds one stack per flavour and runs the panel-on tests, including a separate 300 s browser soak, because the browser is a different client.

**What each harness check needs to see.** Each step writes a text log. `infra/scripts/assert_harness_log.py` fails on any `FAIL` or `SKIP` line, any non-zero failed, skipped, did-not-run or flaky count, a log with no passing result, and any named check that is absent (for example the T-6 hash checks, `T-2: zero calls`, `sigterm: the backend exits 0`, and the browser summary `on: passed, off: passed, preview: passed`). pytest steps keep the JUnit no-skip check.

**Where the browser spec lives.** `e2e/p3/observations.spec.ts`, with its own `e2e/playwright.p3.config.ts` (it imports and extends `playwright.config.ts`, so the loopback guard, the one worker and the no-recording settings are inherited). It is deliberately outside `e2e/tests/` and outside the default config's `testDir`: the Phase 2 `npm test` (phase2-stack) discovers exactly its original 7 tests and never collects these 10 (8 for the panel on, 1 off, 1 preview), which need stacks only `p3_browser_acceptance.py` builds. The first CI run showed why: with the spec in `e2e/tests/` the Phase 2 browser step collected it and failed.

**Timeouts, cleanup and evidence.** Every harness command is wrapped in `timeout`. Each job removes only the projects it created (`cbdc-p3s-*` under its own `$RUNNER_TEMP` directory, by `p3_stack.py down`, which refuses any other name), also after a failure or cancellation. It never prunes Docker. Container logs of this job's projects (last 400 lines each) and the text logs are kept for 7 days as an artifact. Playwright's output directory is deleted by the runner and never uploaded, because a failure snapshot can list form values.

## 2. AD-6 coverage

| Test | Where | Evidence |
|---|---|---|
| T-1 | `acceptance-stack` | the same two requests on the plain stack and on the observations stack in six states; identical `decision_id`, API decision and stored engine response; a different request must differ |
| T-2 | `acceptance-stack` | zero rows and zero inference `/v1/route`, `/v1/compare`, `/v1/explain` calls during a burst, with positive controls first. The browser job also asserts no routing request during its five minutes |
| T-3 | `acceptance-browser` | events change no form field, default, option or selection; the request carries exactly the form's five fields |
| T-4 | `contracts` (unchanged) | import rules with deliberate violations |
| T-5 | `runtime` (unchanged) | **ingestion side only** (D-25) |
| T-6 | `acceptance-stack` | 300 s soak; SHA-256 of `src`, `data` (including the knowledge base), `outputs`, `contracts/test-vectors` and `services/inference` on the host and the same trees inside the inference container, before and after; the T-1 requests before and after must give the same `decision_id` and engine responses |
| T-7 | `guards` and `regression-gate` | see §4 |
| T-8 | `guards` | see §3 |
| T-9 | not applicable | no displayed context is recorded (AD-1 §6 item 5) |
| T-10 | `acceptance-browser` | the routing result has no currency code, no symbol other than `$`, and no conversion wording. This is a text check on the result region |

## 3. T-8: exact scope

The check is `python e2e/p3_safeguards.py text`. It scans, as UTF-8 text:

- **The UI:** every `.ts`, `.tsx`, `.md`, `.html`, `.json` and `.css` file under `services/web/src` (133 files at this commit).
- **The 10 documents:**
  1. `README.md`
  2. `CLAUDE.md`
  3. `docs/PHASE2_STATUS.md`
  4. `docs/PROJECT_HANDOVER.md`
  5. `docs/PHASE3_MILESTONE_3_1_PLAN.md`
  6. `infra/README.md`
  7. `contracts/README.md`
  8. `services/backend/README.md`
  9. `services/web/README.md`
  10. `services/ingestion/README.md`

A listed document that is missing, or an empty UI folder, **fails** the check; it never shrinks the scope silently.

**Phrases** (AD-6 §6, D-15, scope §1.3): "live routing", "routing on/with/using live data" (and the real-time variants), "real-time optimal route", "real-time routing". A line that quotes a phrase only to forbid it passes: the phrase must be quoted after an explicit prohibition ("do not describe ... as", "never call it", "is never used"), or follow "is not". A bare "no" or "not" elsewhere on the line excuses nothing.

**Not scanned (exclusions):**
- `services/web/test/` and every other test file, which quote the phrases as assertions;
- the Phase 3 design documents (`PHASE3_SCOPE.md`, `PHASE3_AD1_COMPONENT_VIEW.md`, `PHASE3_AD4_EVENT_ENVELOPE.md`, `PHASE3_AD6_ENGINE_BOUNDARY.md`), which quote the phrases in order to forbid them, and this document;
- other documents (`PHASE2_API_CONTRACT.md`, `PHASE2_ARCHITECTURE.md`, the Stage 1x results, the roadmap) and any other README;
- build output and `node_modules`; and the generated bundle.

**Human wording review is still required.** The check is a pattern match. It cannot judge a sentence that implies live routing without using the listed words, and a crafted sentence that imitates a denial could pass. Before sign-off a person reads the UI strings (`services/web/src/features/observations/ObservationPanel.tsx` and the dashboard copy) and the status wording of the 10 documents against scope §1.3 and §6, and records that review with the gate evidence.

## 4. T-7: baseline and regression suites

- **Baseline:** commit `28da68f`, the merge of PR #14 (Phase 2 integrated, all CI checks passed). It must be an ancestor of the commit under test, so the job clones the full history.
- **Protected paths:** `src/`, `data/`, `outputs/`, `tests/`, `contracts/fixtures/`, `contracts/test-vectors/`, `contracts/openapi/`, `services/inference/`, the backend `routes`, `mappers` and `inferenceClient` folders, the root Phase 1 `.py` scripts and the requirements files. A modification, deletion or rename there fails. An addition fails unless it is in `AUTHORIZED_ADDITIONS`, which holds one file: `contracts/test-vectors/event_payload_hash.v1.json` (AD-4 §10).
- **Suites:** the Phase 1 and Phase 2 suites are **not run again**. `regression-gate` waits for the existing workflows on the pull request head commit through the REST API. `tests` (Phase 1, Windows) and `phase2-docker` are required. `phase2-integration` and `phase2-stack` are path-filtered: if they ran they must have passed, and the log states which did not run, so nothing is claimed for them.
- **Branch protection** requires the single gate check `phase3-acceptance` (§6), not these four jobs one by one: `phase3-observations.yml` is path-filtered, so an unrelated pull request never creates them, and a required check that is never reported blocks the merge for ever.

## 5. Evidence limitations (what is not shown)

1. **A live `503 SHUTTING_DOWN` is not shown on a real stack.** The sigterm phase proves the backend exits 0 within its grace period, ends every open stream, and refuses a stream requested right after the signal. The refusal it accepts is a `502` from Nginx, a refused connection, or `503 SHUTTING_DOWN` with `Retry-After: 1`. Which one occurs depends on a race between the backend closing its listener and Nginx noticing. The exact `503 SHUTTING_DOWN` body and header are asserted only in the backend's own tests, with the hub in its shutting-down state, not on a running stack. The code is in `services/backend/src/observations/route.ts`.
2. **T-5, inference side.** Not run or claimed (D-25; B-4 stays unresolved for AD-10).
3. **No live source.** Every event is synthetic. The streaming pipeline has been exercised with synthetic events only; no live source is integrated.
4. **Test-only fake ingestion.** The fault, stale and outage evidence comes from `infra/testing/fault_ingestion/`, which is not in any production image.
5. **Preview mode is built outside the production image.** `services/web/Dockerfile` has no `VITE_API_MODE` build argument, so the browser job builds a preview bundle from the unmodified sources in a throwaway Node container and copies it into the plain stack's Nginx. It proves the app's preview behaviour (the preview notice is shown, no panel, no stream request), not a preview production image.
6. **Hidden-tab behaviour is emulated** by overriding `document.visibilityState` and dispatching `visibilitychange`; it is not a real background tab. Component tests cover `pageshow`, `online` and the combined triggers.
7. **Narrow screens (confirmed).** The panel is desktop-only: `DashboardPage` shows the desktop dashboard from `(min-width: 1024px)` and only `DashboardDesktop` mounts the panel (AD-1 v0.5 §3.3.4), and `services/web/test/observations/dashboard.test.tsx` asserts "makes no stream request below 1024px, where the mobile dashboard is shown". The browser test confirms it at 390 px (no panel, no stream request, no sideways scrolling) and confirms the panel fits at exactly 1024 px. The AD-1 text does not define a mobile panel; adding one would be a frontend change that needs its own approval.
8. **T-10 is a text check** on the result region, not a proof over every screen.
9. **Latency and soak numbers are from one disposable runner each**; the p95 budget check depends on the runner's clock and load. A failure there should be read, not re-run blindly.
10. **Runtime estimates in §1 are unmeasured in CI.**
11. **T-6 hashes cover** the trees named in §2. They do not cover a Docker image digest, a model checkpoint outside `outputs/`, or the PostgreSQL contents (rows are checked by T-1 and T-2).
12. **The regression gate can only wait for what GitHub reports.** If an existing workflow is renamed, the gate's required list (`infra/scripts/wait_for_workflows.py`) must change with it; a test checks that the names exist.

## 6. The required gate: `phase3-acceptance`

`phase3-observations.yml` is path-filtered, and GitHub creates no check for a workflow that a pull request's files do not trigger. A required check of that kind would stay "Expected" and block every unrelated pull request. The gate is a separate workflow, `.github/workflows/phase3-acceptance-gate.yml`, with **no path filter**. The PR #50 candidate reports `phase3-acceptance` on pull requests into `main` and `feature/phase3-platform`, and on pushes to those branches.

**What it does** (`infra/scripts/phase3_acceptance_gate.py`):
- **Not required:** no changed file matches the trusted path list. The check passes at once and says so. An unrelated pull request is never blocked.
- **Required:** a changed file matches, or anything is uncertain. The `phase3-observations` run of the **same commit** must have concluded `success`, and each of the four acceptance jobs (`guards`, `regression-gate`, `acceptance-stack`, `acceptance-browser`, by exact display name) must have ended `success`. A skipped, failed, cancelled, timed-out or missing job fails the gate. There is no tiering: all four are always required.
- **Same commit:** only runs named `phase3-observations` whose head SHA equals the pull request head count. The newest run of that commit decides, so an older success never hides a newer run that is still going or has failed, and a run of another commit is ignored.
- **Fail closed:** an unreadable or malformed path list, an unsupported pattern, a failed `git diff`, a missing or all-zero base commit, a manual run, or a run that never starts (15 minutes of grace) all make acceptance required or fail the gate. Waiting is bounded (below).
- **Budget:** the longest `needs` chain of `phase3-observations.yml` is `contracts` 15 + `backend-observations` 20 + `acceptance-stack` 90 = 125 minutes. The gate waits at most 125 minutes and its job timeout is 135. A normal run takes about 15 minutes. A test recomputes the chain from the workflow, so a longer job budget cannot silently outgrow the gate. A failed acceptance job ends the wait at once.
- **Trusted base:** the workflow extracts the script from the pull request's **base** commit and runs that copy. The path list is the base commit's `phase3-observations.yml`. The head's list can only add: if it lost any pattern the base has, acceptance is required (filter tampering), and a change to the gate's own files (`phase3-observations.yml`, the gate workflow, the gate script, its test) always requires acceptance. Only when the base has no copy of the script (the pull request that introduces the gate) does it fall back to the head's copy, with a warning.

**Triggers fixed in the same change.** T-7 protects the root Phase 1 `*.py` scripts and the requirements files, which had no trigger in `phase3-observations.yml`. `*.py` (root only), `requirements.txt`, `requirements-lock.txt` and the gate's own files are now in its path list, and a test checks that every protected path from `e2e/p3_safeguards.py` is covered.

### Branch-protection settings (repository admin; not made by the pull request)

The [PR #50 exception record](reviews/PR50_REVIEW_FOLLOW_UP.md#owner-decision--manual-merge-control-for-pr-50) documents the owner's conditional manual enforcement for that PR alone. Required CI and independent approvals remain mandatory, and GitHub does not enforce these manual conditions.

For `feature/phase3-platform` (a branch protection rule, or an equivalent ruleset):

| Setting | Value |
|---|---|
| Require a pull request before merging | on, at least 1 approval |
| Dismiss stale approvals when new commits are pushed | on |
| Require status checks to pass before merging | on |
| Required checks (exact names) | `phase3-acceptance`; `pytest` (the Phase 1 job of `tests.yml`); `tracked secret files` and `changed areas` (always reported by `phase2-docker.yml`) |
| Require branches to be up to date before merging | on |
| Block force pushes | on |
| Allow deletions | off |
| Do not allow bypassing the above settings (applies to administrators) | on |

- **Do not require** `phase2-integration`, `phase2-stack` or any individual `phase3-observations` job: they are path-filtered at the workflow level and would block unrelated pull requests. (The `phase2-docker` image jobs are skipped by a job-level condition, which GitHub treats as passing, but they are not needed here.)
- **Select the check by its name,** `phase3-acceptance`, and confirm in the settings dialog that the source is the GitHub Actions app. The check appears in the list only after the workflow has run once on the branch, so the first run must precede the rule.
- **`main`:** use the same settings, with an exact `main` target and active enforcement. The candidate already includes the trigger. Require approval of the most recent reviewable push by someone other than the pusher. Require `oidc-smoke` from GitHub Actions to enforce the live OIDC regression. The hardening dispatch remains separate review evidence. GitHub approval counts cannot establish independence for authored areas, so reviewers still record that separately.

### Residual risks

1. **The gate workflow file runs from the pull request head.** GitHub runs a `pull_request` workflow as it is in the head. A pull request can edit `phase3-acceptance-gate.yml` (for example to skip the script) and its own gate run will use that edit. The base copy of the script and path list protects the logic, not the file. What covers it is the required human approval of the pull request, and the fact that the edit is visible in the diff and is itself an acceptance-relevant change. **No `CODEOWNERS` or other governance change is made here.** Whoever approves must read changes under `.github/workflows/` as security-relevant.
2. **A repository administrator can change the settings or edit the rule.** "Do not allow bypassing" removes the bypass for pushes and merges, not the ability to edit the rule itself.
3. **The gate trusts GitHub's API for the run and its jobs.** A `phase3-observations` job that passes without testing anything (for example an `acceptance-stack` that returns success early) is a defect in that job, not in the gate. Its log checks (`assert_harness_log.py`) are what guard against this.
4. **Bootstrap.** The pull request that introduces the gate has no base copy of the script, so the gate runs the head's copy (with a warning). It still treats its own files as acceptance-relevant, so it requires and verifies the `phase3-observations` run of that commit; but the logic that decided is the pull request's own, so that one result is not independently trusted and the pull request is also checked by review and by the other jobs. The gate is not yet a required check when it merges. Checked locally with the gate step's own shell code: with no script at the base the head's copy is used and acceptance is required; with the script at the base, the base copy runs, an unrelated change is "not required", and a head that rewrites the script is not executed.
5. **Path matching is GitHub's own glob subset.** `*` stays within a path segment and `**` crosses segments; negated patterns (`!`) are rejected and make acceptance required. A file that matches nothing in the list cannot trigger acceptance, so a new protected path must be added to the list (and a test fails when a protected prefix is not covered).
6. **Pushes to the platform branch are checked too, but a branch protection rule does not apply to a check that arrives after a push.** The pull request check is the control.
7. **A re-run of a failed run replaces its conclusion.** The newest run of the commit decides, so a re-run that succeeds turns the gate green on the next gate run; the gate itself must be re-run after the acceptance jobs are re-run.

## 7. Browser test: the reload and the end of the old stream

**What failed.** On the merge commit `27ba481` the `@on` test "leaving the dashboard closes the stream, and returning opens exactly one" failed at its last count, after `page.reload()`: `streams.open` expected 1, received 2. Panel-off and preview passed. It had passed in four earlier CI runs, so it was intermittent.

**Verified root cause (measured on one isolated stack, not read from the CI log alone).** The test counted open streams as "requests started minus requests reported ended". A reload destroys the document that owned the old stream, and the browser does not always report the end of a request that teardown cancelled.
- Run 1: in 30 reloads, 1 old stream's `requestfailed` was never delivered, and it never arrived later (the count stayed one too high for the remaining 25 steps). Run 2: 1 in 60 (iteration 34). Together 2 in 90 reloads. No delivered event ever arrived late, so a bounded `expect.poll` could not have fixed it.
- The server was not affected: with the page holding one stream, exactly two more streams (the per-user cap of 3) opened in all 110 steps (40 in run 1, 70 in run 2), including both steps with the lost event. Where measured (run 1), it took 31 to 356 ms. Exactly one new stream started in every step, and still one after settling.
- Navigation inside the page (the history link and back) reported its stream end in every observed step (20 of 20), because the app aborts those itself.

**The fix (test only: `e2e/p3/observations.spec.ts`, `e2e/p3/streams.ts`).** Before the reload the test takes a snapshot of the open stream requests and forgets exactly those afterwards. It asserts that the reload opened exactly one stream, that it is open, and that nothing reconnected after settling. The closing of the old connection is proved on the server: `freeStreamSlots()` opens probe streams as the same user and requires `PER_USER_STREAM_LIMIT - 1` to fit, under a bounded `expect.poll` (5 s, no fixed sleeps). Each probe request is bounded (3 s), registered for abort before it is sent, and every probe connection is aborted in a `finally`. The test also waits for `Receiving` before it takes its baseline, because run in isolation it otherwise counted the first stream. The acceptance criteria are unchanged: one open stream after a reload, exactly one new connection, and the old one closed.

**Negative controls (all observed).**
- A connection held open from outside, standing in for an old connection that was not released: the free-slot count is 1, the server poll fails, and it recovers once the connection is closed.
- A second stream opened by the page itself: the open count becomes 2, so the strict equality assertions fail.
- The probe helper against a local fake server: normal (2 free), one slot held (1 free), connection reset (the call throws), and no answer (the call throws after 3 s). In every case all probe connections were closed within 34 ms.

**Results.** 60 reloads and 10 navigation cycles with the new assertions: 0 failures, where the old counting would have misread 27 of the 60 reloads (all after the one lost event). The real test, repeated 40 times on one stack with the precondition: 40 of 40 passed. Earlier repeats before the precondition failed in isolation (a stream baseline of 0 instead of 1, and one sign-in that did not reach the dashboard); I inspected two of the baseline failures and the sign-in one, and did not trace the rest.

**Limitations.**
1. The repeated real test reloads once per repeat, and a lost event happens in about 2 of 90 reloads, so those 40 passes do not themselves exercise the lost-event path. The 70-step probe did.
2. The hardened helper (the 3 s request bound and abort-before-send) was verified against a local fake server, not on a real stack; the 40 and 70 step runs used the version without it. The change does not touch the logic that was measured.
3. The probes take up to 2 of the user's 3 slots for a few milliseconds. This is only safe while the page already holds its own stream; it must not run while the page is reconnecting.
4. Slot release was measured at 31 to 356 ms; the 5 s bound is generous, not derived. A slow runner could need more.
5. In-page stream aborts (navigation, hidden tab) still depend on the browser reporting the end of the request. It did in all 20 observed navigations, but the loss mechanism is not ruled out there. Only reloads are protected by the server check.
6. One sign-in in the repeated runs did not reach the dashboard within 15 s; it did not recur in 40 further repeats and is unexplained.
7. `AbortSignal.any` needs Node 20.3 or newer (CI uses 20.20.2). The helper is type-checked only by Playwright's loader, not by `tsc`.
