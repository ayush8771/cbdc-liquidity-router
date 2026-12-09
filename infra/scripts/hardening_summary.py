"""The phase3-hardening workflow's verdict, and the one rule that matters most:
an unexecuted check is never a pass.

Why this is a Python script and not shell inside the workflow. The defect this
replaces (H-1) was a blanket `continue-on-error: true` on every job, which made
the workflow run's overall conclusion `success` even when every job failed — a
green check citable as evidence that proved nothing. The replacement must be
*tested*, and YAML-embedded shell cannot be. So the judgement lives here and
`infra/scripts/tests/test_phase3_hardening.py` asserts it.

The rules, each asserted by that test:

* A **selected** job passes only on the literal result `success`. `failure`,
  `cancelled`, `skipped`, an empty string and any unknown value are all **not a
  pass**, and each fails the run.
* `skipped` on a selected job is the dangerous case and is treated as a
  failure, not a pass: it means the check did not execute. H-2's OpenSSL gate
  exists so that a missing capability fails rather than skips, but a job can
  still be skipped for reasons outside this script's knowledge, and a verdict
  that read that as success would be the original defect in a new place.
* A job that was **not selected** by the dispatch input is reported as
  `not selected` and is excluded from the verdict. It is never reported as a
  pass either.
* The verdict is non-zero unless **every** selected job is `success`.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from typing import Mapping

# The checks, in the order they are reported. Keep in step with the job ids
# in .github/workflows/phase3-hardening.yml; the test asserts they match.
JOBS: tuple[str, ...] = ("tls", "faults", "egress", "drills", "restore",
                         # N-4/E-2: the inference-isolation harness, with its positive
                         # AND negative controls. N-8: the retention maintenance path,
                         # which runs only against a disposable database.
                         "inference_egress", "retention", "tls_load")

PASS = "success"


def selected_jobs(selection: str) -> tuple[str, ...]:
    """The jobs a dispatch selection runs. An unknown selection selects none."""
    if selection == "all":
        return JOBS
    return (selection,) if selection in JOBS else ()


def verdict(selection: str, results: Mapping[str, str]) -> tuple[bool, list[tuple[str, str, str]]]:
    """Return (ok, rows). Each row is (job, raw result, verdict word)."""
    chosen = selected_jobs(selection)
    rows: list[tuple[str, str, str]] = []
    ok = bool(chosen)  # a selection that runs nothing is not a pass
    for job in JOBS:
        raw = (results.get(job) or "").strip()
        if job not in chosen:
            rows.append((job, raw or "-", "not selected"))
            continue
        if raw == PASS:
            rows.append((job, raw, "PASS"))
        elif raw == "":
            rows.append((job, "-", "FAIL (no result reported)"))
            ok = False
        elif raw == "skipped":
            rows.append((job, raw, "FAIL (skipped — the check did not execute)"))
            ok = False
        else:
            rows.append((job, raw, f"FAIL ({raw})"))
            ok = False
    return ok, rows


def render(selection: str, ok: bool, rows: list[tuple[str, str, str]]) -> str:
    lines = [
        "## phase3-hardening",
        "",
        f"Selection: `{selection}`",
        "",
        "| Check | Job result | Verdict |",
        "|---|---|---|",
    ]
    lines += [f"| `{job}` | `{raw}` | {word} |" for job, raw, word in rows]
    lines += [
        "",
        f"**RESULT: {'OK' if ok else 'FAIL'}**",
        "",
        "### What a green run here does and does not mean",
        "",
        "It means these checks ran on a GitHub-hosted runner and passed. It is "
        "**not** release evidence:",
        "",
        "* The figures of record stay **3.7-L's**, measured on a single "
        "developer machine. This workflow reproduces the checks; it does not "
        "restate their numbers.",
        "* A shared runner has **unknown contention**, so nothing timing-related "
        "here is comparable to 3.7-L's or 3.7-S's measurements.",
        "* **Official exit criterion 9's figures are 3.7-S's**, measured "
        "**without TLS**. The TLS load job measures request and SSE arrival "
        "latency. Criterion 9's browser chain under TLS remains unmeasured.",
        "* **Official exit criterion 5 is NOT met**: its exposed half needs "
        "**Gate 4** and **E-8**, which **D-26 §1.1** says solo approval cannot "
        "substitute for.",
        "* **3.7-L L-13 is only partly addressed.** These checks becoming "
        "repeatable does not retrospectively change how the recorded figures "
        "were obtained.",
        "* This workflow gates nothing: it is dispatch-only and is **not a "
        "required check**. Do not make it one without its own authorization.",
    ]
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--selection", required=True, help="the dispatch `checks` input")
    parser.add_argument(
        "--results",
        required=True,
        help='JSON object of job id to GitHub `needs.<job>.result`, e.g. {"tls": "success"}',
    )
    args = parser.parse_args(argv)

    try:
        results = json.loads(args.results)
        if not isinstance(results, dict):
            raise ValueError("results must be a JSON object")
    except (json.JSONDecodeError, ValueError) as exc:
        # Fail closed: an unreadable result set is not a pass.
        print(f"RESULT: FAIL (unreadable --results: {exc})")
        return 1

    ok, rows = verdict(args.selection, {str(k): str(v) for k, v in results.items()})
    text = render(args.selection, ok, rows)
    print(text)

    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write(text)

    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
