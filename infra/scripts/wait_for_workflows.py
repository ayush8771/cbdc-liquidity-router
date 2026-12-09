#!/usr/bin/env python3
"""Waits for the existing Phase 1/Phase 2 workflows on a commit and requires them to have passed (AD-6 T-7, Dev D, Stage 7 CI).

T-7 says the Phase 1 and 2 suites pass unmodified. Those suites already run in tests.yml and the phase2-* workflows, so this does
not run them again: it reads their result for the same commit through the GitHub REST API (the default GITHUB_TOKEN, `actions: read`).

  REQUIRED  workflows that run on every pull request and push; absent after the wait is a failure.
  OPTIONAL  workflows with a path filter; if one ran for the commit it must have passed, and if it did not run nothing is claimed.
What ran and what did not is printed, so the evidence says what was and was not covered.

  python infra/scripts/wait_for_workflows.py --repo OWNER/NAME --sha SHA [--timeout 3600] [--poll 30]   (token in GITHUB_TOKEN)
Exit status 0 when everything that ran passed, 1 otherwise, 2 on unusable arguments. Standard library only.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.request

REQUIRED = ("tests", "phase2-docker")
OPTIONAL = ("phase2-integration", "phase2-stack")
DOCKER_CORE_JOBS = {"changed areas", "tracked secret files"}
DOCKER_DISPATCH_JOBS = DOCKER_CORE_JOBS | {"compose configuration", "backend images",
                                          "web image", "inference image"}
WORKFLOW_PATHS = {f".github/workflows/{name}.yml": name for name in REQUIRED + OPTIONAL}


# A conclusion that says "this run was superseded or stopped", not "the code is
# bad". A rapid second push cancels the previous commit's runs through their own
# `concurrency: cancel-in-progress`, and before 5 December 2026 this gate read
# that cancellation as a failure: a red run that said nothing about the code
# (docs/PHASE3_CI_OBSERVATIONS_ANALYSIS.md §3.1).
#
# **A cancellation is never a pass.** It is treated as "no answer yet", so the
# gate keeps waiting for a successful run of that workflow on this commit, and
# fails when the wait runs out. Only `success` on the correct commit satisfies it.
INCONCLUSIVE = ("cancelled", "stale", "skipped", None)


def judge(runs: list, required=REQUIRED, optional=OPTIONAL) -> tuple:
    """(finished, failures, pending, notes) from workflow runs [{name, status, conclusion}] of one commit.

    Per workflow name, over **every** run the API returned for this commit:

    * any run that completed `success` satisfies it — a rerun is how this
      project clears a flake, and it discloses the rerun;
    * otherwise a run still queued or in progress means **pending**;
    * otherwise a `cancelled`, `stale` or `skipped` run means **pending** too:
      superseded, so there is no answer yet, and never a pass;
    * otherwise a completed run with any other conclusion — `failure`,
      `timed_out`, `action_required`, `neutral` — is a **failure**, at once.
    """
    by_name = {}
    for r in runs:
        by_name.setdefault(r["name"], []).append(r)
    failures, pending, notes = [], [], []
    for name in required + optional:
        mine = by_name.get(name)
        if not mine:
            if name in required:
                pending.append(f"{name}: not found yet")
            else:
                notes.append(f"{name}: did not run for this commit (path filter); nothing is claimed for it")
            continue
        successful = [r for r in mine if r["status"] == "completed" and r["conclusion"] == "success"]
        if name == "phase2-docker":
            complete = [r for r in successful if (
                not r.get("event") or (
                    DOCKER_DISPATCH_JOBS if r["event"] == "workflow_dispatch" else DOCKER_CORE_JOBS
                ) <= set(r.get("successful_jobs", []))
            )]
            if successful and not complete and all(r["status"] == "completed" for r in mine):
                source = "dispatch" if all(r.get("event") == "workflow_dispatch" for r in successful) else "run"
                failures.append(f"{name}: successful {source} lacks full Docker job coverage")
                continue
            successful = complete
        if successful:
            notes.append(f"{name}: success")
            if name == "phase2-docker" and "successful_jobs" in successful[0]:
                missing = DOCKER_DISPATCH_JOBS - set(successful[0]["successful_jobs"])
                if missing:
                    notes.append(f"{name}: no successful job evidence for {', '.join(sorted(missing))}")
            continue
        running = [r for r in mine if r["status"] != "completed"]
        if running:
            pending.append(f"{name}: {running[0]['status']}")
            continue
        superseded = [r for r in mine if r["conclusion"] in INCONCLUSIVE]
        bad = [r for r in mine if r["conclusion"] not in INCONCLUSIVE]
        if bad:
            failures.append(f"{name}: {bad[0]['conclusion']}")
        else:
            # Pending, with the reason named: the caller's timeout is what turns
            # an endlessly superseded workflow into a failure.
            pending.append(f"{name}: {superseded[0]['conclusion']}, waiting for a successful run")
    return not pending, failures, pending, notes


def wait(get_runs, timeout: float, poll: float, clock=time.monotonic, sleep=time.sleep, grace: float = 900, optional_grace: float = 0) -> int:
    """`grace`: a REQUIRED workflow that has not appeared at all after this many seconds never will (path filter, rename), so fail then."""
    start = clock()
    end = start + timeout
    while True:
        finished, failures, pending, notes = judge(get_runs())
        waiting_for_registration = (
            clock() - start < optional_grace
            and any("did not run" in note for note in notes)
        )
        if failures or (finished and not waiting_for_registration):  # a failure ends the wait at once
            for n in notes:
                print(f"INFO {n}")
            for f in failures:
                print(f"::error::{f}")
            return 1 if failures else 0
        if clock() >= end:
            # Never a pass: an unfinished or superseded workflow fails here.
            print("::error::timed out waiting for a successful run of: " + "; ".join(pending))
            return 1
        absent = [p for p in pending if p.endswith("not found yet")]
        if absent and clock() - start >= grace:
            print("::error::a required workflow never started for this commit: " + "; ".join(absent))
            return 1
        sleep(poll)


def matching_run(run: dict, sha: str, event: dict) -> bool:
    if run.get("path") not in WORKFLOW_PATHS or run.get("head_sha") != sha:
        return False
    pr = event.get("pull_request")
    if pr:
        return run.get("event") == "pull_request" and any(
            item["number"] == pr["number"] and item["base"]["sha"] == pr["base"]["sha"]
            for item in run.get("pull_requests", [])
        )
    return run.get("event") in {"push", "workflow_dispatch"}


def fetch(repo: str, sha: str, token: str, event: dict) -> list:
    req = urllib.request.Request(f"https://api.github.com/repos/{repo}/actions/runs?head_sha={sha}&per_page=100",
                                 headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"})
    with urllib.request.urlopen(req, timeout=30) as r:
        runs = [run for run in json.load(r)["workflow_runs"] if matching_run(run, sha, event)]
    for run in runs:
        run["name"] = WORKFLOW_PATHS[run["path"]]
        if run["name"] == "phase2-docker" and run["conclusion"] == "success":
            url = (f"https://api.github.com/repos/{repo}/actions/runs/{int(run['id'])}"
                   f"/attempts/{int(run['run_attempt'])}/jobs?per_page=100")
            with urllib.request.urlopen(urllib.request.Request(url, headers=dict(req.header_items())), timeout=30) as r:
                run["successful_jobs"] = [j["name"] for j in json.load(r)["jobs"]
                                          if j["conclusion"] == "success"]
    return runs


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--repo", required=True)
    ap.add_argument("--sha", required=True)
    ap.add_argument("--timeout", type=float, default=3600)
    ap.add_argument("--poll", type=float, default=30)
    ap.add_argument("--grace", type=float, default=900, help="seconds to wait for a required workflow to appear at all")
    args = ap.parse_args(argv)
    token = os.environ.get("GITHUB_TOKEN", "")
    if not token or not re.fullmatch(r"[\w.-]+/[\w.-]+", args.repo) or not re.fullmatch(r"[0-9a-f]{40}", args.sha):
        print("GITHUB_TOKEN, --repo OWNER/NAME and a 40-character --sha are required", file=sys.stderr)
        return 2
    event = {}
    if event_path := os.environ.get("GITHUB_EVENT_PATH"):
        with open(event_path, encoding="utf-8") as handle:
            event = json.load(handle)
    return wait(lambda: fetch(args.repo, args.sha, token, event), args.timeout, args.poll,
                grace=args.grace, optional_grace=120)


if __name__ == "__main__":
    sys.exit(main())
