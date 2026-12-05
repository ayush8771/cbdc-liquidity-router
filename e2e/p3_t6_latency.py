#!/usr/bin/env python3
"""T6 render-latency measurement (AD-8 section 2.4 gap 1a, AD8-Q9; evidence E-3), Phase 3.5-S.

Builds one disposable observations stack with infra/scripts/p3_stack.py, with the web image built
VITE_OBSERVATIONS=on VITE_T6_PROBE=on so the harness-only render hook exists, runs the @t6 test of
e2e/p3/t6Latency.spec.ts against it, and always removes the stack.

  python e2e/p3_t6_latency.py [--soak-seconds 300] [--load-mode sustained] [--root DIR] [--keep]

--load-mode (Phase 3.7-S, owner decision Q-2) builds the stack with the synthetic load mode on,
so section 3.1's T1-to-T6 figure is measured UNDER LOAD rather than at the D-24 2 events/s: the
same four pass-throughs e2e/p3_load.py sets, including the durable handoff that carries the rate.
`off` is the default and leaves the stack exactly as it was. A burst is `peak_a`; AD-8 section 6.2
authorizes it for up to 10 s, so --soak-seconds must be at most 10 with it.

What it measures, in two tests against one stack:
  @t6           section 3.2's T5-to-T6 segment, and section 3.1's T1-to-T6 end to end. T1 is
                `retrieved_at` and T6 the paint, paired through section 2.4's correlated marker
                (`server_time`) on the single host of F-6, so section 3.1 is MEASURED, not bounded.
                The older composed lower bound is reported beside it and never merged with it.
  @t6reconnect  section 3.4's reconnect-to-render and first-snapshot figures, over --reconnects real
                backend restarts. The interval starts where AD-8 starts it -- the backend reachable
                through the edge proxy, polled at 50 ms on the published port.
  @t6causes     section 3.4 FROM EACH RECOVERABLE CAUSE of AD-1 section 3.3.2 -- a network error, a
                5xx, one protocol fault and `offline` -- with the excluded states (a 429 with
                Retry-After, the hidden tab, a permanent 401) measured and NOT counted. Acceptance
                item A-5, criterion N-4. In e2e/p3/reconnect.spec.ts.

Reports are printed and written to <root>/t6-output/t6-latency.json and t6-reconnect.json.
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
# The same pass-throughs e2e/p3_load.py uses, so the two drivers measure one configuration.
LOAD_ENV = {"CBDC_INGESTION_SPOOL_DIR": "/var/lib/cbdc-ingestion/spool",
            "OBSERVATIONS_HANDOFF": "on", "OBSERVABILITY": "on"}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--soak-seconds", type=int, default=300)
    ap.add_argument("--reconnects", type=int, default=8, help="real backend restarts for the section 3.4 figures")
    ap.add_argument("--load-mode", choices=("off", "sustained", "peak_a"), default="off",
                    help="synthetic load mode for the stack under measurement (default: off, the D-24 rate)")
    ap.add_argument("--only", choices=("soak", "reconnect", "causes"), help="run just one of the three tests")
    ap.add_argument("--root", type=Path, default=p3.default_root())
    ap.add_argument("--keep", action="store_true")
    args = ap.parse_args(argv)
    if args.soak_seconds < 10:
        print("--soak-seconds is at least 10", file=sys.stderr)
        return 2
    if args.load_mode == "peak_a" and args.soak_seconds > 10:
        # AD-8 §6.2 authorizes 100 events/s "for up to 10 s"; a longer burst is a different
        # envelope and this driver will not produce a figure for one.
        print("peak_a is a burst: --soak-seconds must be 10 (AD-8 §6.2 authorizes up to 10 s)", file=sys.stderr)
        return 2

    out_dir = args.root / "t6-output"       # Playwright's own outputDir; it is cleared each run
    report_dir = args.root / "t6-reports"   # ours, so phase 2 cannot delete phase 1's report
    try:
        extra = {**LOAD_ENV, "CBDC_INGESTION_LOAD_MODE": args.load_mode} if args.load_mode != "off" else None
        state = p3.up(args.root, None, False, 0, True, WEB_ARGS, extra)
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
            E2E_RECONNECTS=str(args.reconnects),
            E2E_LOAD_MODE=args.load_mode,
            E2E_OUTPUT_DIR=str(out_dir),
            E2E_REPORT_DIR=str(report_dir),
            E2E_PYTHON=sys.executable,
            E2E_P3_STACK=str(REPO / "infra" / "scripts" / "p3_stack.py"),
        )
        npx = shutil.which("npx") or "npx"
        # Each tag is its own Playwright run: the reconnect test restarts the backend, and a soak
        # sharing that stack would have its own stream dropped under it.
        # "@t6 " with the trailing space, because --grep is a regex and a bare "@t6" also
        # matches "@t6reconnect": the reconnect test would then run in both phases.
        phases = [("soak", "@t6 ", "t6-latency.json"), ("reconnect", "@t6reconnect", "t6-reconnect.json"),
                  ("causes", "@t6causes", "t6-causes.json")]
        if args.only:
            phases = [ph for ph in phases if ph[0] == args.only]
        rc = 0
        for name, tag, filename in phases:
            print("")
            print(f"===== T6 {name} (project {state['project']}, port {state['port']}, "
                  f"soak {args.soak_seconds}s, reconnects {args.reconnects}, "
                  f"load {args.load_mode})", flush=True)
            step = subprocess.run(
                [npx, "playwright", "test", "-c", "playwright.p3.config.ts",
             "reconnect.spec.ts" if name == "causes" else "t6Latency.spec.ts", "--grep", tag],
                cwd=REPO / "e2e",
                env=env,
            ).returncode
            report = report_dir / filename
            if report.is_file():
                print("")
                print(report.read_text(encoding="utf-8"))
                print(f"report: {report}")
            else:
                print(f"no {filename} was written: the {name} measurement did not complete", file=sys.stderr)
                step = step or 1
            rc = rc or step
        return 0 if rc == 0 else 1
    finally:
        if not args.keep:
            p3.cleanup(state, args.root)


if __name__ == "__main__":
    sys.exit(main())
