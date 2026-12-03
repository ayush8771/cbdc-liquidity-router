#!/usr/bin/env python3
"""T6 render-latency measurement (AD-8 section 2.4 gap 1a, AD8-Q9; evidence E-3), Phase 3.5-S.

Builds one disposable observations stack with infra/scripts/p3_stack.py, with the web image built
VITE_OBSERVATIONS=on VITE_T6_PROBE=on so the harness-only render hook exists, runs the @t6 test of
e2e/p3/t6Latency.spec.ts against it, and always removes the stack.

  python e2e/p3_t6_latency.py [--soak-seconds 300] [--root DIR] [--keep]

What it measures: T5 (a stream message decoded in the browser) to T6 (the commit that showed it),
on the browser's monotonic clock, against AD-8 section 3.2's p95 <= 250 ms. It does NOT measure the
section 3.1 T1-to-T6 end-to-end figure; e2e/p3_stream_probe.py measures emitted_at-to-arrival, and
the two are reported separately. The report is printed and written to <root>/t6-output/t6-latency.json.
Exit status: 0 when the measurement passed its budget, 1 otherwise, 2 on unusable arguments.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "infra" / "scripts"))
import p3_stack as p3  # noqa: E402

WEB_ARGS = ["VITE_OBSERVATIONS=on", "VITE_T6_PROBE=on"]


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--soak-seconds", type=int, default=300)
    ap.add_argument("--root", type=Path, default=p3.default_root())
    ap.add_argument("--keep", action="store_true")
    args = ap.parse_args(argv)
    if args.soak_seconds < 10:
        print("--soak-seconds is at least 10", file=sys.stderr)
        return 2

    out_dir = args.root / "t6-output"
    try:
        state = p3.up(args.root, None, False, 0, True, WEB_ARGS)
    except p3.HarnessError as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    try:
        env = dict(
            os.environ,
            E2E_BASE_URL=f"http://127.0.0.1:{state['port']}",
            E2E_TOKENS_FILE=str(Path(state["work"]) / "smoke-tokens.json"),
            E2E_STACK_PROJECT=state["project"],
            E2E_STACK_ROOT=str(args.root),
            E2E_SOAK_SECONDS=str(args.soak_seconds),
            E2E_OUTPUT_DIR=str(out_dir),
            E2E_PYTHON=sys.executable,
            E2E_P3_STACK=str(REPO / "infra" / "scripts" / "p3_stack.py"),
        )
        npx = shutil.which("npx") or "npx"
        print(f"\n===== T6 latency (project {state['project']}, port {state['port']}, soak {args.soak_seconds}s)", flush=True)
        rc = subprocess.run(
            [npx, "playwright", "test", "-c", "playwright.p3.config.ts", "t6Latency.spec.ts", "--grep", "@t6"],
            cwd=REPO / "e2e",
            env=env,
        ).returncode
        report = out_dir / "t6-latency.json"
        if report.is_file():
            print(f"\n{report.read_text(encoding='utf-8')}\nreport: {report}")
        else:
            print("\nno report was written: the measurement did not complete", file=sys.stderr)
        return 0 if rc == 0 else 1
    finally:
        if not args.keep:
            p3.cleanup(state, args.root)


if __name__ == "__main__":
    sys.exit(main())
