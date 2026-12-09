"""The T-7 gate's judgement, and the one rule that matters most: a cancelled run
is never a pass (docs/PHASE3_CI_OBSERVATIONS_ANALYSIS.md R-1).

Before 5 December 2026 `judge` collected every conclusion that was not `success`
as a failure, so when a second push cancelled the previous commit's `tests` run
the gate failed with `tests: cancelled` — a red run that said nothing about the
code. The fix must satisfy two things at once, and both are asserted here:

* a cancellation must **not** be read as a pass, ever;
* it must **not** be read as a failure either, because a newer run exists.
"""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "infra" / "scripts"))

import wait_for_workflows as wfw  # noqa: E402


def run(name: str, conclusion: str | None, status: str = "completed") -> dict:
    return {"name": name, "status": status, "conclusion": conclusion}


def both(tests: list, docker: list | None = None) -> list:
    return tests + (docker if docker is not None else [run("phase2-docker", "success")])


def test_the_happy_case_passes():
    finished, failures, pending, _notes = wfw.judge(both([run("tests", "success")]))
    assert (finished, failures, pending) == (True, [], [])


@pytest.mark.parametrize("conclusion", ["cancelled", "stale", "skipped", None])
def test_an_inconclusive_run_is_pending_and_never_a_pass(conclusion):
    finished, failures, pending, _ = wfw.judge(both([run("tests", conclusion)]))
    assert finished is False, "a cancelled run must not finish the wait"
    assert failures == [], "and it must not be reported as a failure either"
    assert pending and pending[0].startswith("tests: ")
    assert "waiting for a successful run" in pending[0]


def test_a_success_for_the_same_commit_satisfies_the_gate_whatever_else_ran():
    """A rerun is how this project clears a flake, and it discloses the rerun."""
    for other in ("cancelled", "failure", "timed_out"):
        finished, failures, pending, notes = wfw.judge(
            both([run("tests", other), run("tests", "success")]))
        assert (finished, failures, pending) == (True, [], []), other
        assert "tests: success" in notes


@pytest.mark.parametrize("conclusion", ["failure", "timed_out", "action_required", "neutral"])
def test_a_real_failure_still_fails_at_once(conclusion):
    finished, failures, _pending, _ = wfw.judge(both([run("tests", conclusion)]))
    assert failures == [f"tests: {conclusion}"] and finished is True


def test_inference_only_docker_dispatch_is_not_full_regression_evidence():
    dispatch = dict(run("phase2-docker", "success"), event="workflow_dispatch",
                    successful_jobs=["inference image"])
    _, failures, _, _ = wfw.judge(both([run("tests", "success")], [dispatch]))
    assert failures == ["phase2-docker: successful dispatch lacks full Docker job coverage"]
    dispatch["successful_jobs"] = list(wfw.DOCKER_DISPATCH_JOBS)
    assert wfw.judge(both([run("tests", "success")], [dispatch]))[:3] == (True, [], [])


def test_a_run_still_going_is_pending():
    finished, failures, pending, _ = wfw.judge(both([run("tests", None, status="in_progress")]))
    assert (finished, failures) == (False, [])
    assert pending == ["tests: in_progress"]


def test_a_missing_required_workflow_is_pending_and_a_missing_optional_one_is_a_note():
    finished, failures, pending, notes = wfw.judge([run("phase2-docker", "success")])
    assert finished is False and failures == [] and pending == ["tests: not found yet"]
    assert any("phase2-integration" in n and "nothing is claimed" in n for n in notes)


def test_an_optional_workflow_that_ran_must_still_have_passed():
    _f, failures, _p, _n = wfw.judge(both([run("tests", "success")]) + [run("phase2-stack", "failure")])
    assert failures == ["phase2-stack: failure"]


def test_an_optional_workflow_that_was_cancelled_is_pending_not_a_pass():
    finished, failures, pending, _ = wfw.judge(both([run("tests", "success")]) + [run("phase2-stack", "cancelled")])
    assert failures == [] and finished is False and pending[0].startswith("phase2-stack: cancelled")


# ---------------------------------------------------------------- the wait loop
class _Clock:
    def __init__(self) -> None:
        self.t = 0.0

    def __call__(self) -> float:
        return self.t


def test_the_wait_times_out_rather_than_passing_an_endlessly_cancelled_workflow(capsys):
    clock = _Clock()

    def tick(seconds: float) -> None:
        clock.t += seconds

    code = wfw.wait(lambda: both([run("tests", "cancelled")]), timeout=100, poll=10,
                    clock=clock, sleep=tick, grace=1000)
    assert code == 1, "never 0: a cancellation is not a pass"
    out = capsys.readouterr().out
    assert "timed out waiting for a successful run" in out and "tests: cancelled" in out


def test_the_wait_returns_as_soon_as_a_later_run_succeeds():
    clock = _Clock()
    answers = [both([run("tests", "cancelled")]), both([run("tests", "cancelled"), run("tests", "success")])]

    code = wfw.wait(lambda: answers.pop(0) if answers else both([run("tests", "success")]),
                    timeout=100, poll=10, clock=clock, sleep=lambda s: setattr(clock, "t", clock.t + s), grace=1000)
    assert code == 0 and answers == []


def test_a_required_workflow_that_never_appears_fails_after_the_grace_window(capsys):
    clock = _Clock()
    code = wfw.wait(lambda: [run("phase2-docker", "success")], timeout=10_000, poll=10,
                    clock=clock, sleep=lambda s: setattr(clock, "t", clock.t + s), grace=100)
    assert code == 1 and "never started for this commit" in capsys.readouterr().out

def test_pr_evidence_requires_workflow_path_head_pr_and_base():
    event = {"pull_request": {"number": 50, "base": {"sha": "base"}}}
    candidate = {"path": ".github/workflows/phase2-docker.yml", "head_sha": "head",
                 "event": "pull_request",
                 "pull_requests": [{"number": 50, "base": {"sha": "base"}}]}
    assert wfw.matching_run(candidate, "head", event)
    assert not wfw.matching_run(dict(candidate, path=".github/workflows/lookalike.yml"), "head", event)
    assert not wfw.matching_run(candidate, "other-head", event)
    assert not wfw.matching_run(dict(candidate, event="workflow_dispatch"), "head", event)
    assert not wfw.matching_run(
        dict(candidate, pull_requests=[{"number": 50, "base": {"sha": "old-base"}}]), "head", event
    )


def test_successful_pr_docker_without_core_jobs_cannot_pass():
    docker = dict(run("phase2-docker", "success"), event="pull_request",
                  successful_jobs=["inference image"])
    _, failures, _, _ = wfw.judge(both([run("tests", "success")], [docker]))
    assert failures == ["phase2-docker: successful run lacks full Docker job coverage"]


def test_optional_failure_registering_late_is_seen():
    clock = _Clock()

    def runs():
        evidence = both([run("tests", "success")])
        if clock() >= 10:
            evidence.append(run("phase2-integration", "failure"))
        return evidence

    assert wfw.wait(runs, timeout=100, poll=10, optional_grace=30,
                    clock=clock, sleep=lambda s: setattr(clock, "t", clock.t + s)) == 1
