"""The phase3-hardening workflow's failure reporting, and the defect it replaces.

The first version of `.github/workflows/phase3-hardening.yml` carried a blanket
`continue-on-error: true` on every job. The effect was that the workflow run's
overall conclusion was `success` even when every job failed: a green check,
citable as evidence, that proved nothing. It is the same class of defect that
3.7-L's own six-pass review caught five times — checks that printed PASS while
proving nothing — and it is worse than having no workflow, because it
manufactures evidence.

Corrections H-1 to H-6 are asserted here, in two groups:

* the verdict's semantics, against `infra/scripts/hardening_summary.py`, which
  exists as a script precisely so that this judgement can be tested at all;
* the workflow file's own invariants, which no runtime test can reach.

The rule that matters most, asserted several ways below: **an unexecuted check
is never a pass.**
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "infra" / "scripts"))

import hardening_summary as hs  # noqa: E402

WORKFLOW = ROOT / ".github" / "workflows" / "phase3-hardening.yml"
# Kept in step with hardening_summary.JOBS deliberately: the summary's judgement and this
# file's expectations must never disagree about what a run contains.
CHECK_JOBS = ("tls", "faults", "egress", "drills", "restore", "inference_egress",
              "retention", "tls_load")
ALL_PASS = {job: "success" for job in CHECK_JOBS}


@pytest.fixture(scope="module")
def workflow() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def jobs(workflow: dict) -> dict:
    return workflow["jobs"]


# --------------------------------------------------------------------------
# The verdict: what counts as a pass.
# --------------------------------------------------------------------------


def test_every_selected_job_passing_is_the_only_pass():
    ok, _ = hs.verdict("all", ALL_PASS)
    assert ok is True


@pytest.mark.parametrize("bad", ["failure", "cancelled", "skipped", "", "weird", "SUCCESS"])
def test_one_bad_result_fails_the_run(bad: str):
    """H-1. A failing, cancelled, skipped, missing or unrecognised result fails.

    `SUCCESS` is included deliberately: the comparison is exact, so a case
    change must not be read as a pass.
    """
    results = dict(ALL_PASS, faults=bad)
    ok, rows = hs.verdict("all", results)
    assert ok is False
    verdicts = {job: word for job, _raw, word in rows}
    assert verdicts["faults"].startswith("FAIL")
    assert verdicts["tls"] == "PASS"


def test_a_skipped_selected_job_is_a_failure_not_a_pass():
    """The dangerous case, stated on its own: skipped means it did not run."""
    ok, rows = hs.verdict("all", dict(ALL_PASS, drills="skipped"))
    assert ok is False
    word = next(w for job, _r, w in rows if job == "drills")
    assert "skipped" in word and word.startswith("FAIL")


def test_every_job_failing_does_not_yield_a_pass():
    """The exact scenario the old blanket continue-on-error turned green."""
    ok, _ = hs.verdict("all", {job: "failure" for job in CHECK_JOBS})
    assert ok is False


# --------------------------------------------------------------------------
# The verdict: selected versus not selected (H-3).
# --------------------------------------------------------------------------


def test_a_single_selection_judges_only_that_job():
    results = dict.fromkeys(CHECK_JOBS, "skipped")
    results["tls"] = "success"
    ok, rows = hs.verdict("tls", results)
    assert ok is True, "the four unselected jobs must not drag the verdict down"
    words = {job: word for job, _raw, word in rows}
    assert words["tls"] == "PASS"
    for job in ("faults", "egress", "drills", "restore"):
        assert words[job] == "not selected"


def test_not_selected_is_never_reported_as_a_pass():
    _ok, rows = hs.verdict("tls", dict.fromkeys(CHECK_JOBS, "skipped") | {"tls": "success"})
    for job, _raw, word in rows:
        if job != "tls":
            assert word != "PASS"


def test_a_selection_that_runs_nothing_is_not_a_pass():
    """An unknown selection selects no job; a run that asserted nothing fails."""
    ok, _ = hs.verdict("nonsense", ALL_PASS)
    assert ok is False


def test_the_selected_job_still_has_to_pass():
    ok, _ = hs.verdict("restore", dict(ALL_PASS, restore="failure"))
    assert ok is False


# --------------------------------------------------------------------------
# The command-line surface: exit codes and fail-closed parsing.
# --------------------------------------------------------------------------


def test_main_exits_zero_only_on_a_clean_run(capsys):
    assert hs.main(["--selection", "all", "--results", json.dumps(ALL_PASS)]) == 0
    assert "RESULT: OK" in capsys.readouterr().out


def test_main_exits_non_zero_on_any_failure(capsys):
    code = hs.main(["--selection", "all", "--results", json.dumps(dict(ALL_PASS, egress="failure"))])
    assert code == 1
    assert "RESULT: FAIL" in capsys.readouterr().out


@pytest.mark.parametrize("payload", ["not json", "[]", '"a string"', "null"])
def test_unreadable_results_fail_closed(payload: str, capsys):
    """A result set this script cannot read is not a pass."""
    assert hs.main(["--selection", "all", "--results", payload]) == 1
    assert "RESULT: FAIL" in capsys.readouterr().out


def test_the_rendered_summary_states_the_evidence_limitations(capsys):
    """H-5. A green run must carry its own non-evidence statement."""
    hs.main(["--selection", "all", "--results", json.dumps(ALL_PASS)])
    out = capsys.readouterr().out
    assert "not** release evidence" in out or "NOT release evidence" in out or "not\n**release" in out or "**not** release evidence" in out
    assert "criterion 9" in out and "criterion 5" in out
    assert "Gate 4" in out and "E-8" in out
    assert "L-13" in out


def test_summary_is_written_to_the_github_step_summary(tmp_path, monkeypatch, capsys):
    target = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(target))
    hs.main(["--selection", "all", "--results", json.dumps(ALL_PASS)])
    assert "RESULT: OK" in target.read_text(encoding="utf-8")


# --------------------------------------------------------------------------
# The workflow file's own invariants. No runtime test can reach these.
# --------------------------------------------------------------------------


def test_no_job_carries_continue_on_error(jobs: dict):
    """H-1, the defect itself. Masking must not come back."""
    offenders = [name for name, job in jobs.items() if "continue-on-error" in job]
    assert offenders == [], (
        f"continue-on-error masks failures and makes the run's conclusion meaningless: {offenders}"
    )


def test_no_step_carries_continue_on_error(jobs: dict):
    offenders = [
        f"{name}:{step.get('name') or step.get('uses')}"
        for name, job in jobs.items()
        for step in job.get("steps", [])
        if "continue-on-error" in step
    ]
    assert offenders == [], offenders


def test_every_job_is_pinned_to_ubuntu_24_04(jobs: dict):
    """H-6. A floating label makes security evidence non-reproducible, and the
    image version is exactly what changes OpenSSL and the TLS behaviour."""
    unpinned = {name: job.get("runs-on") for name, job in jobs.items() if job.get("runs-on") != "ubuntu-24.04"}
    assert unpinned == {}, unpinned


def test_the_workflow_is_dispatch_only(workflow: dict):
    """It gates nothing by being unrequired and untriggered, never by masking."""
    triggers = workflow.get(True) or workflow.get("on")
    assert set(triggers) == {"workflow_dispatch"}, triggers


def test_the_summary_job_needs_every_check_and_always_runs(jobs: dict):
    """H-3. A verdict that can be skipped is not a verdict."""
    summary = jobs["summary"]
    assert set(summary["needs"]) == set(CHECK_JOBS)
    assert summary["if"] in (True, "always()", "${{ always() }}")


def test_the_summary_job_runs_the_tested_script(jobs: dict):
    body = yaml.dump(jobs["summary"])
    assert "hardening_summary.py" in body
    assert "--selection" in body and "--results" in body


def test_summary_receives_each_dependency_result(jobs: dict):
    step = next(step for step in jobs["summary"]["steps"] if step.get("name") == "verdict")
    expression = step["env"]["RESULTS"]
    template = expression.split("'")[1]
    dependencies = re.findall(r"needs\.(\w+)\.result", expression)
    assert json.loads(template.format(*dependencies)) == {job: job for job in CHECK_JOBS}


def test_the_openssl_prerequisite_fails_closed(jobs: dict):
    """H-2. An older runner must fail the job, not skip its only real step.

    The previous version guarded `p3_tls.py --up` on the OpenSSL check's own
    output, so a runner below 3.5 produced a `success` job with nothing
    asserted.
    """
    steps = jobs["tls"]["steps"]
    gate = next(s for s in steps if "openssl" in (s.get("name") or "").lower())
    assert "exit 1" in gate["run"], "the OpenSSL prerequisite must fail, not warn"

    run_step = next(s for s in steps if "p3_tls.py" in (s.get("run") or ""))
    assert "if" not in run_step, (
        "the TLS check must not be conditional on the prerequisite: a skipped check "
        "reports success and asserts nothing"
    )


def test_the_check_jobs_match_the_scripts_job_list(jobs: dict):
    """The verdict cannot judge a job it does not know about."""
    assert set(hs.JOBS) == set(CHECK_JOBS)
    assert set(jobs) == set(CHECK_JOBS) | {"summary"}


def test_every_check_job_uploads_its_evidence_even_when_it_fails(jobs: dict):
    """H-4. Run logs expire; a failing run's evidence is the interesting one."""
    for name in CHECK_JOBS:
        uploads = [
            s for s in jobs[name]["steps"] if "upload-artifact" in (s.get("uses") or "")
        ]
        assert uploads, f"{name} uploads no evidence"
        assert any(u.get("if") in (True, "always()", "${{ always() }}") for u in uploads), (
            f"{name}'s artefact upload is not unconditional, so a failing run loses its evidence"
        )


def _prose() -> str:
    """The workflow's comment prose as one line, so an assertion about content
    is not defeated by where a comment happens to wrap."""
    text = WORKFLOW.read_text(encoding="utf-8")
    stripped = (line.lstrip().lstrip("#").strip() for line in text.splitlines())
    return " ".join(part for part in stripped if part)


def test_the_workflow_documents_its_evidence_limitations():
    """H-5, at the top of the file where a reader starts."""
    prose = _prose()
    assert "EVIDENCE LIMITATIONS" in prose
    assert "NOT release evidence" in prose
    assert "L-13" in prose and "criterion 5" in prose and "criterion 9" in prose
    assert "browser chain under TLS remains UNMEASURED" in prose


def test_the_safeguards_are_preserved():
    """The corrections must not have loosened what the workflow promises."""
    prose = _prose().lower()
    for promise in (
        "dispatch-only",
        "not a required check",
        "no provider request",
        "exposes nothing",
        "activates no gated feature",
        "weakens no security assertion",
    ):
        assert promise in prose, promise


# ---- the fixes for the first dispatch's four failures (run 47993494354) -----------------------
#
# What failed, and what each test below holds:
#   tls      the runner ships OpenSSL 3.0.13, so H-2's prerequisite refused. A pinned image now
#            provides >= 3.5, and the refusal remains if neither route does.
#   faults   the same missing OpenSSL, but UNGUARDED: it crashed inside make_certs. It now
#            carries the same provisioning step.
#   drills   ModuleNotFoundError: rfc8785, declared in infra/scripts/requirements.txt and never
#            installed.
#   restore  its own baseline failed for a missing third role URL; that fix is in
#            infra/scripts/tests/test_restore_privileges_check.py.

OPENSSL_JOBS = ("tls", "faults")


def openssl_step(jobs: dict, job: str) -> dict:
    steps = jobs[job]["steps"]
    found = [s for s in steps if "openssl" in (s.get("name") or "").lower()]
    assert len(found) == 1, f"{job} must carry exactly one OpenSSL provisioning step, got {len(found)}"
    return found[0]


@pytest.mark.parametrize("job", OPENSSL_JOBS)
def test_every_job_that_generates_certificates_provisions_openssl(jobs: dict, job: str):
    # `faults` had no prerequisite at all, so it crashed with a traceback instead of a reason.
    step = openssl_step(jobs, job)
    assert "exit 1" in step["run"], "the prerequisite must fail, not warn"
    assert "if" not in step, "the provisioning step itself must never be conditional"


@pytest.mark.parametrize("job", OPENSSL_JOBS)
def test_the_fallback_image_is_pinned_by_digest(jobs: dict, job: str):
    run = openssl_step(jobs, job)["run"]
    assert "alpine/openssl@sha256:" in run, (
        "a floating tag makes security evidence non-reproducible: pin the image by digest"
    )
    assert "--network none" in run, "certificate material needs no network"


@pytest.mark.parametrize("job", OPENSSL_JOBS)
def test_the_version_inside_the_image_is_verified_not_assumed(jobs: dict, job: str):
    run = openssl_step(jobs, job)["run"]
    # Pulling an image proves nothing about what it contains.
    assert "docker run" in run and "version" in run
    assert "in_image" in run, "the image's own openssl version must be read and checked"
    assert run.count("at_least_35") >= 3, "both routes must go through the same version test"


@pytest.mark.parametrize("job", OPENSSL_JOBS)
def test_the_substantive_step_is_never_conditional(jobs: dict, job: str):
    scripts = {"tls": "p3_tls.py", "faults": "live_fault_check.py"}
    step = next(s for s in jobs[job]["steps"] if scripts[job] in (s.get("run") or ""))
    assert "if" not in step, (
        "a check skipped because a prerequisite failed reports success and asserts nothing"
    )


def test_the_drills_job_installs_its_declared_dependencies(jobs: dict):
    steps = jobs["drills"]["steps"]
    install = next((s for s in steps if "pip install" in (s.get("run") or "")), None)
    assert install is not None, "the drills harness imports rfc8785; it must be installed"
    assert "infra/scripts/requirements.txt" in install["run"], "install the DECLARED set"
    assert "pip check" in install["run"], "a broken dependency set must fail here, not later"
    # And the install must come before the check that needs it.
    names = [s.get("name") or s.get("uses") or "" for s in steps]
    assert names.index(install.get("name")) < next(
        i for i, s in enumerate(steps) if "p3_drills.py" in (s.get("run") or "")
    )


def test_the_generator_delegates_to_the_image_only_when_it_is_asked_to():
    text = (ROOT / "infra" / "scripts" / "gen_tls_cert.sh").read_text(encoding="utf-8")
    assert "CBDC_OPENSSL_IMAGE" in text
    # Unset means the host's openssl, exactly as before: no silent container use.
    assert 'if [ -n "${CBDC_OPENSSL_IMAGE:-}" ]; then' in text
    assert "--network none" in text, "the generator's container needs no network either"
    # It must not fall back to a weaker route when the delegation fails.
    assert "return 2" in text


# ---- the two jobs added for N-4 and N-8 ------------------------------------------------------

def test_the_inference_egress_job_runs_the_harness_with_both_controls(jobs: dict):
    steps = jobs["inference_egress"]["steps"]
    run = next(s for s in steps if "p3_inference_egress.py" in (s.get("run") or ""))
    assert "--up" in run["run"], "it must bring up its own disposable stack"
    assert "if" not in run, "a skipped isolation check asserts nothing"
    # The harness itself carries the negative control; assert that here so the job cannot be
    # pointed at a positive-only script later.
    harness = (ROOT / "e2e" / "p3_inference_egress.py").read_text(encoding="utf-8")
    assert "NEGATIVE CONTROL" in harness
    assert "negative_control(state, rig)" in harness


def test_the_retention_job_is_disposable_only_and_grants_nothing(jobs: dict):
    steps = jobs["retention"]["steps"]
    run = next(s for s in steps if "retention_maintenance_check.py" in (s.get("run") or ""))
    assert "if" not in run
    script = (ROOT / "infra" / "scripts" / "retention_maintenance.py").read_text(encoding="utf-8")
    # The refusal that makes this job safe to run in CI at all.
    assert "guard_disposable" in script and "DISPOSABLE = re.compile" in script
    # SQL-SHAPED statements, not the words: the script's own prose has to be able to say
    # "no TRUNCATE is sought" and "cbdc_app is never granted deletion".
    import re as _re
    for pattern in (r"GRANT\s+\w+(\s*\([^)]*\))?\s+ON", r"CREATE\s+ROLE",
                    r"ALTER\s+ROLE", r"TRUNCATE\s+TABLE", r"DROP\s+TABLE"):
        found = _re.search(pattern, script.upper())
        assert found is None, f"{found.group(0)}: outside R-2's authorization"


def test_both_new_jobs_are_pinned_and_upload_their_evidence(jobs: dict):
    for name in ("inference_egress", "retention"):
        assert jobs[name]["runs-on"] == "ubuntu-24.04", name
        upload = [s for s in jobs[name]["steps"] if "upload-artifact" in (s.get("uses") or "")]
        assert upload and all(s.get("if") == "always()" for s in upload), name


def test_the_tls_load_job_provisions_openssl_and_uses_only_the_authorized_load_mode(jobs: dict):
    steps = jobs["tls_load"]["steps"]
    gate = next(s for s in steps if "openssl" in (s.get("name") or "").lower())
    assert "exit 1" in gate["run"], "it generates a certificate, so the prerequisite must fail closed"
    run = next(s for s in steps if "p3_tls_load.py" in (s.get("run") or ""))
    assert "if" not in run
    driver = (ROOT / "e2e" / "p3_tls_load.py").read_text(encoding="utf-8")
    assert '"sustained"' in driver, "the authorized synthetic mode"
    for forbidden in ('"peak_a"', '"peak_b"'):
        assert forbidden not in driver, f"{forbidden} is not authorized here"
    # And it must disclaim criterion 9 rather than imply it.
    assert "NOT criterion 9" in driver
