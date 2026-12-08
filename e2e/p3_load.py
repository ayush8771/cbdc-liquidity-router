#!/usr/bin/env python3
"""Synthetic load and soak driver (Phase 3.7-S slice S2; AD-8 section 6.2, section 9 N-1/N-2/N-3/N-13).

Owner decision Q-2 (4 December 2026) authorizes the synthetic 20 events/s sustained and
100 events/s burst load modes for Phase 3.7-S only. This is the driver that uses them.

It builds ONE disposable observations stack with infra/scripts/p3_stack.py, with
  CBDC_INGESTION_LOAD_MODE   the mode under test (sustained = 20/s, peak_a = 100/s)
  CBDC_INGESTION_SPOOL_DIR   the durable spool, so the per-event handoff path carries the load
  OBSERVATIONS_HANDOFF=on    the backend half of that path
  OBSERVABILITY=on           the AD-8 section 7.1 metrics surface, on container loopback only
opens SSE streams on the published port, samples the metrics surface while the load runs, and
always removes the stack.

  python e2e/p3_load.py [--mode sustained] [--seconds 300] [--streams 3] [--root DIR] [--keep]

What it measures, and what each figure is NOT:
  arrival latency      `retrieved_at` (T1) to the moment the frame arrives at a programmatic SSE
                       client, both on this one host. This is AD-8 section 2.3.1's NARROWER
                       interval, not T1 to T6: T6 is the browser's paint and is measured only by
                       e2e/p3_t6_latency.py. The two are never added together.
  segment latencies    AD-8 section 3.2's T1-T2 and T3-T4, from the backend's own histograms.
  producer rate        the spool frontier's advance over the window: the rate actually reached,
                       never the rate configured.
  handoff accounting   AD-8 section 6.1a's G-1 identity on the only path that carries events one
                       by one: received = accepted + late + duplicates + conflicts + refused.
  burst recovery       after a peak_a burst, how long the pipeline takes to report `ok` again with
                       no handoff lag and arrival latency back inside AD-8 section 3.1's p95
                       (section 9 N-3's second half). The burst's END is produced by re-creating the
                       ingestion service on the D-24 rate, because a load mode is fixed for the life
                       of a process: a producer reconfiguration, not an in-process rate change.
  defect counters      observation_unaccounted_total and stream_newest_dropped_total, which must
                       be ZERO, and the coalescing counter, which is expected to be non-zero.

Reported with every figure (AD-8 section 9 "Reporting rules"): the window, the sample size, the
event rate, the host, the commit and the seed, and the sentence "streaming pipeline exercised with
synthetic events only; no live source integrated" (scope section 6).

Exit status: 0 when every asserted budget held, 1 when one did not or the run failed, 2 on
unusable arguments.
"""
from __future__ import annotations

import argparse
import json
import platform
import statistics
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "infra" / "scripts"))
import p3_stack as p3  # noqa: E402

SPOOL_DIR = "/var/lib/cbdc-ingestion/spool"
STREAM_PATH = "/api/rt/v1/observations/stream"
SYNTHETIC_NOTE = "streaming pipeline exercised with synthetic events only; no live source integrated"

# AD-8 section 3.1 and section 3.2. The end-to-end row is the budget for T1 to T6; what this
# driver measures is strictly narrower, so it is checked against the same numbers as a
# NECESSARY condition and reported as such, never as evidence for T1 to T6.
BUDGET_MS = {"p50": 250, "p95": 1000, "p99": 2000, "ceiling": 5000}
SEGMENT_BUDGET_MS = {"T1-T2": 50, "T3-T4": 300}
MODE_RATES = {"off": 2.0, "sustained": 20.0, "peak_a": 100.0}


class LoadError(RuntimeError):
    pass


# ----------------------------------------------------------------- the stack's own surfaces
def exec_node(state: dict, script: str, timeout: int = 60) -> str:
    """Runs a Node snippet INSIDE the backend container and returns its stdout."""
    out = p3.run(p3.compose_args(state) + ["exec", "-T", "backend", "node", "-e", script],
                 env=p3.compose_env(state), capture=True, check=False, timeout=timeout)
    if out.returncode != 0:
        raise LoadError(f"backend exec failed ({out.returncode}): {out.stdout.strip()[:300]}")
    return out.stdout


def surface(state: dict, path: str) -> str:
    """GET one path from the loopback-only metrics surface (Q-7: it is not published)."""
    script = (
        "const http=require('node:http');"
        f"http.get({{host:'127.0.0.1',port:9464,path:'{path}'}},r=>{{"
        "let b='';r.on('data',c=>b+=c);r.on('end',()=>{process.stdout.write(b)});"
        "}).on('error',e=>{console.error(e.code||'error');process.exit(3)});"
    )
    return exec_node(state, script)


def parse_exposition(text: str) -> list:
    """[(name, labels, value)] from Prometheus text exposition. Comments are skipped."""
    samples = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        name, _, rest = line.partition("{" if "{" in line else " ")
        if "{" in line:
            label_block, _, value = rest.partition("}")
            labels = {}
            for pair in label_block.split(","):
                if "=" in pair:
                    key, _, val = pair.partition("=")
                    labels[key.strip()] = val.strip().strip('"')
            value = value.strip()
        else:
            labels, value = {}, rest.strip()
        try:
            samples.append((name, labels, float(value)))
        except ValueError:
            continue
    return samples


def counter(samples: list, name: str, **match) -> float:
    return sum(v for n, labels, v in samples
               if n == name and all(labels.get(k) == val for k, val in match.items()))


def histogram(samples: list, name: str, **match) -> dict:
    """{upper bound in ms or inf: cumulative count} for one histogram."""
    buckets = {}
    for n, labels, value in samples:
        if n != f"{name}_bucket" or any(labels.get(k) != val for k, val in match.items()):
            continue
        le = float("inf") if labels.get("le") == "+Inf" else float(labels.get("le", "nan"))
        buckets[le] = buckets.get(le, 0.0) + value
    return dict(sorted(buckets.items()))


def bucket_quantile(buckets: dict, q: float):
    """A quantile from cumulative buckets, interpolated inside the bucket, or None with no data."""
    if not buckets:
        return None
    total = list(buckets.values())[-1]
    if total <= 0:
        return None
    target = q * total
    lower, lower_count = 0.0, 0.0
    for le, count in buckets.items():
        if count >= target:
            if le == float("inf"):
                return lower  # past the last finite bound: reported as the bound, never as infinity
            if count == lower_count:
                return le
            return lower + (le - lower) * (target - lower_count) / (count - lower_count)
        lower, lower_count = le, count
    return lower


# ------------------------------------------------------------------------------ SSE clients
class StreamReader(threading.Thread):
    """One SSE consumer. Records arrival latency per update frame, on this host's clock."""

    def __init__(self, url: str, token: str, stop: threading.Event, context=None):
        """`context`: an ssl.SSLContext for an https URL (N-5). None keeps the plain behaviour."""
        super().__init__(daemon=True)
        self.url, self.token, self.stop = url, token, stop
        self.context = context
        self.latencies: list = []
        # (monotonic at arrival, latency ms), so the recovery window after a
        # burst can be cut out of the same run rather than inferred from another.
        self.stamped: list = []
        self.frames = {"snapshot": 0, "update": 0, "heartbeat": 0, "other": 0}
        self.error = None

    def run(self) -> None:
        request = urllib.request.Request(self.url, headers={
            "Authorization": f"Bearer {self.token}", "Accept": "text/event-stream"})
        try:
            with urllib.request.urlopen(request, timeout=30, context=self.context) as response:
                event, data = None, None
                for raw in response:
                    if self.stop.is_set():
                        return
                    line = raw.decode("utf-8", "replace").rstrip("\r\n")
                    if line.startswith("event: "):
                        event = line[7:]
                    elif line.startswith("data: "):
                        data = line[6:]
                    elif line == "" and event is not None:
                        self._record(event, data)
                        event, data = None, None
        except Exception as exc:  # noqa: BLE001 - a dropped stream must not kill the run
            if not self.stop.is_set():
                self.error = f"{type(exc).__name__}: {exc}"

    def _record(self, event: str, data) -> None:
        self.frames[event if event in self.frames else "other"] += 1
        if event != "update" or not data:
            return
        arrived_ms = time.time() * 1000
        try:
            value = json.loads(data).get("value") or {}
            retrieved = ((value.get("event") or {}).get("timestamps") or {}).get("retrieved_at")
        except ValueError:
            return
        if not retrieved:
            return
        t1 = time.mktime(time.strptime(retrieved[:19], "%Y-%m-%dT%H:%M:%S"))
        t1 = (t1 - time.timezone) * 1000 + float(retrieved[20:23] or 0)
        latency = max(0.0, arrived_ms - t1)
        self.latencies.append(latency)
        self.stamped.append((time.monotonic(), latency))


# ------------------------------------------------------------- recovery after the burst
# AD-8 §9 N-3 has two halves: the budgets hold THROUGHOUT the burst, and the system
# RECOVERS within 10 s of its end. A load mode is fixed for the life of a process, so
# the burst's end is produced the only way this stack allows: the ingestion service is
# re-created with CBDC_INGESTION_LOAD_MODE=off, the approved D-24 rate. That is a
# producer reconfiguration, not an in-process rate change, and it is disclosed as such.
# The spool is a named volume, so the backlog the burst left behind SURVIVES the
# re-creation and draining it is genuinely measured.
RECOVERY_LIMIT_S = 10.0


def set_load_mode(state: dict, mode: str) -> None:
    """Re-creates the ingestion service alone, on a different load mode."""
    state.setdefault("extra_env", {})["CBDC_INGESTION_LOAD_MODE"] = mode
    p3.run(p3.compose_args(state) + ["up", "-d", "--no-build", "--force-recreate", "ingestion"],
           env=p3.compose_env(state), timeout=180)


def recover_after_burst(state: dict, readers: list, limit_s: float = RECOVERY_LIMIT_S) -> dict:
    """Ends the burst and measures how long the pipeline takes to come back.

    Recovered means all three at once, as AD-8 §3.1 and §6.1a define them: the
    observation path reports `ok`, the durable handoff has no lag left (the burst's
    backlog is drained), and update frames are arriving again inside §3.1's p95.
    """
    burst_end = time.monotonic()
    before = json.loads(surface(state, "/ready"))
    set_load_mode(state, "off")
    deadline = burst_end + limit_s + 5  # polled past the limit, so a miss is measured, not just failed
    steps = []
    recovered_at = None
    while time.monotonic() < deadline:
        time.sleep(0.5)
        try:
            ready = json.loads(surface(state, "/ready"))
        except (LoadError, ValueError):
            continue  # the re-created producer is not answering yet; that is part of the interval
        at_s = round(time.monotonic() - burst_end, 2)
        handoff = ready.get("handoff") or {}
        lag = float(handoff.get("lag", 0) or 0)
        fresh = [ms for mono, ms in
                 [(m, v) for r in readers for m, v in r.stamped] if mono > burst_end]
        p95 = percentiles(fresh).get("p95")
        ok = (ready.get("status") == "ok" and lag == 0
              and p95 is not None and p95 <= BUDGET_MS["p95"])
        steps.append({"at_s": at_s, "status": ready.get("status"), "lag": lag,
                      "post_burst_frames": len(fresh), "post_burst_p95_ms": p95})
        print(f"  recovery +{at_s:>5}s  status={ready.get('status')} lag={lag:.0f} "
              f"frames={len(fresh)} p95={p95}", flush=True)
        if ok:
            recovered_at = at_s
            break
    post = [ms for mono, ms in [(m, v) for r in readers for m, v in r.stamped] if mono > burst_end]
    return {"limit_s": limit_s, "recovered_after_s": recovered_at, "steps": steps,
            "lag_at_burst_end": float((before.get("handoff") or {}).get("lag", 0) or 0),
            "post_burst_latency_ms": percentiles(post)}


# ----------------------------------------------------------------------------------- the run
def percentiles(values: list) -> dict:
    if not values:
        return {}
    ordered = sorted(values)
    pick = lambda q: ordered[min(len(ordered) - 1, int(q * len(ordered)))]  # noqa: E731
    return {"samples": len(ordered), "p50": round(pick(0.50), 1), "p95": round(pick(0.95), 1),
            "p99": round(pick(0.99), 1), "max": round(ordered[-1], 1),
            "mean": round(statistics.fmean(ordered), 1)}


def run_load(state: dict, mode: str, seconds: int, streams: int, sample_seconds: int,
             recover: bool = False) -> dict:
    tokens = json.loads((Path(state["work"]) / "smoke-tokens.json").read_text(encoding="utf-8"))
    base = f"http://127.0.0.1:{state['port']}"
    stop = threading.Event()
    readers = []
    roles = [r for r in tokens if r != "viewer"] or list(tokens)
    for index in range(streams):
        role = roles[index % len(roles)]
        reader = StreamReader(f"{base}{STREAM_PATH}", tokens[role]["token"], stop)
        reader.start()
        readers.append(reader)
    time.sleep(2)  # the streams open and take their first snapshot before the window starts

    started = time.monotonic()
    first = {"metrics": parse_exposition(surface(state, "/metrics")), "ready": json.loads(surface(state, "/ready"))}
    samples = []
    while time.monotonic() - started < seconds:
        time.sleep(min(sample_seconds, max(1, seconds - (time.monotonic() - started))))
        ready = json.loads(surface(state, "/ready"))
        samples.append({"at_s": round(time.monotonic() - started, 1), "ready": ready})
        print(f"  +{samples[-1]['at_s']:>6}s  status={ready.get('status')} "
              f"streams={ready.get('streams')} handoff_position={(ready.get('handoff') or {}).get('position')}",
              flush=True)
    window_s = time.monotonic() - started
    last = {"metrics": parse_exposition(surface(state, "/metrics")), "ready": json.loads(surface(state, "/ready"))}
    # Measured with the streams still open: a recovery figure taken after the
    # consumers were closed would measure nothing a client experiences.
    recovery = recover_after_burst(state, readers) if recover else None
    stop.set()
    for reader in readers:
        reader.join(timeout=5)

    return {"window_s": round(window_s, 1), "first": first, "last": last, "samples": samples,
            "recovery": recovery,
            "readers": [{"frames": r.frames, "error": r.error, "latency_ms": percentiles(r.latencies)} for r in readers],
            "latency_ms": percentiles([ms for r in readers for ms in r.latencies])}


def verdicts(mode: str, result: dict) -> list:
    """[(name, ok, detail)] — every assertion this run makes, passed or not."""
    out = []
    metrics = result["last"]["metrics"]
    before, after = result["first"]["ready"], result["last"]["ready"]
    window = result["window_s"]

    # The producer rate actually reached, from the spool frontier.
    def frontier(ready: dict) -> float:
        handoff = ready.get("handoff") or {}
        return float(handoff.get("position", 0)) + float(handoff.get("lag", 0))

    emitted = frontier(after) - frontier(before)
    rate = emitted / window if window else 0.0
    target = MODE_RATES[mode]
    # Within 15% of the mode's rate: the generator drops a tick rather than queue a backlog,
    # so a shortfall is a real capacity finding and is reported as a failure, not smoothed.
    out.append((f"producer reached {target} events/s", rate >= 0.85 * target,
                f"{rate:.2f} events/s over {window:.0f} s ({emitted:.0f} events)"))
    recovery = result.get("recovery")
    if mode == "peak_a" and recovery:
        # N-3's second half. The burst's end is the producer's re-creation on the D-24
        # rate (set_load_mode), which is disclosed in the report and in the docstring.
        at = recovery["recovered_after_s"]
        out.append((f"N-3: recovered within {recovery['limit_s']:.0f} s of the burst's end",
                    at is not None and at <= recovery["limit_s"],
                    f"recovered after {at} s" if at is not None
                    else f"NOT recovered within {recovery['limit_s'] + 5:.0f} s of polling"))
    elif mode == "peak_a":
        out.append(("N-3's recovery-after-the-burst half is measured", False,
                    "NOT MEASURED: --no-recovery was passed"))

    latency = result["latency_ms"]
    if latency:
        for name, budget in BUDGET_MS.items():
            if name == "ceiling":
                out.append(("no frame past the 5000 ms hard ceiling", latency["max"] <= budget,
                            f"max {latency['max']} ms"))
            else:
                out.append((f"arrival latency {name} <= {budget} ms", latency[name] <= budget,
                            f"{name} {latency[name]} ms over {latency['samples']} frames"))
        # N-1's sample size is a SUSTAINED criterion: a 10-second burst cannot deliver 500
        # frames through a path that polls every 500 ms, and asserting it there would be a
        # failure of the assertion, not of the system.
        if mode == "sustained":
            out.append(("at least 500 delivered frames in the window (N-1's sample size)",
                        latency["samples"] >= 500, f"{latency['samples']} update frames"))
        else:
            out.append((f"N-3: §3.1's budgets held throughout the burst ({latency['samples']} frames)",
                        latency["p95"] <= BUDGET_MS["p95"] and latency["max"] <= BUDGET_MS["ceiling"],
                        f"p95 {latency['p95']} ms, max {latency['max']} ms"))
    else:
        out.append(("update frames were delivered", False, "no update frame arrived"))

    for segment, budget in SEGMENT_BUDGET_MS.items():
        buckets = histogram(metrics, "observation_segment_latency_ms", segment=segment)
        p95 = bucket_quantile(buckets, 0.95)
        out.append((f"segment {segment} p95 <= {budget} ms", p95 is not None and p95 <= budget,
                    "no samples" if p95 is None else f"p95 {p95:.1f} ms"))

    unaccounted = counter(metrics, "observation_unaccounted_total")
    dropped = counter(metrics, "stream_newest_dropped_total")
    out.append(("G-1: observation_unaccounted_total is zero", unaccounted == 0, f"{unaccounted:.0f}"))
    out.append(("G-2: stream_newest_dropped_total is zero", dropped == 0, f"{dropped:.0f}"))

    handoff = after.get("handoff") or {}
    if handoff:
        received = float(handoff.get("received", 0))
        accounted = sum(float(handoff.get(key, 0)) for key in
                        ("accepted", "late", "duplicates", "conflicts", "refusedEvents"))
        out.append(("G-1 identity balances on the handoff path",
                    received == accounted,
                    f"received {received:.0f} = accepted+late+duplicates+conflicts+refused {accounted:.0f}"))
        out.append(("no page was refused for a missing spool offset",
                    float(handoff.get("positionGaps", 0)) == 0, f"{handoff.get('positionGaps')} gaps"))
    else:
        out.append(("the durable handoff path reported counters", False, "no handoff block on /ready"))

    out.append(("every stream stayed open for the whole window",
                all(r["error"] is None for r in result["readers"]),
                "; ".join(r["error"] or "ok" for r in result["readers"])))
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--mode", choices=("sustained", "peak_a"), default="sustained")
    ap.add_argument("--seconds", type=int, default=300, help="the measurement window; AD-8 N-1 needs at least 300")
    ap.add_argument("--streams", type=int, default=3, help="SSE consumers (the per-user limit is 3)")
    ap.add_argument("--sample-seconds", type=int, default=15)
    ap.add_argument("--no-recovery", action="store_true",
                    help="skip N-3's recovery-after-the-burst measurement (peak_a only)")
    ap.add_argument("--root", type=Path, default=p3.default_root())
    ap.add_argument("--out", type=Path, help="where to write the JSON report (default: <root>/load-output/)")
    ap.add_argument("--keep", action="store_true")
    args = ap.parse_args(argv)
    if args.seconds < 10 or args.streams < 1:
        print("--seconds is at least 10 and --streams at least 1", file=sys.stderr)
        return 2
    if args.mode == "peak_a" and args.seconds > 60:
        # AD-8 section 6.2 authorizes 100 events/s "for up to 10 s"; a long burst is a
        # different envelope, and this driver refuses to produce a figure for one.
        print("peak_a is a burst: --seconds must be 60 or less (AD-8 §6.2 authorizes up to 10 s)", file=sys.stderr)
        return 2

    extra = {"CBDC_INGESTION_LOAD_MODE": args.mode, "CBDC_INGESTION_SPOOL_DIR": SPOOL_DIR,
             "OBSERVATIONS_HANDOFF": "on", "OBSERVABILITY": "on"}
    print(f"load mode {args.mode} ({MODE_RATES[args.mode]} events/s), window {args.seconds} s, "
          f"{args.streams} stream(s); {SYNTHETIC_NOTE}", flush=True)
    try:
        state = p3.up(args.root, None, False, 0, True, None, extra)
    except p3.HarnessError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    report = {"mode": args.mode, "configured_rate_per_s": MODE_RATES[args.mode],
              "requested_seconds": args.seconds, "streams": args.streams,
              "host": platform.node(), "python": platform.python_version(),
              "commit": state.get("commit", ""), "seed": "CBDC_INGESTION_SEED default (20261125)",
              "note": SYNTHETIC_NOTE, "started_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    status = 1
    try:
        result = run_load(state, args.mode, args.seconds, args.streams, args.sample_seconds,
                          recover=args.mode == "peak_a" and not args.no_recovery)
        checks = verdicts(args.mode, result)
        report.update({"window_s": result["window_s"], "latency_ms": result["latency_ms"],
                       "readers": result["readers"], "samples": result["samples"],
                       "handoff": (result["last"]["ready"].get("handoff") or {}),
                       "recovery": result.get("recovery"),
                       "checks": [{"check": name, "ok": ok, "detail": detail} for name, ok, detail in checks]})
        print("\n--- AD-8 §9 assertions " + "-" * 50)
        for name, ok, detail in checks:
            print(f"  {'PASS' if ok else 'FAIL'}  {name}: {detail}")
        failed = [name for name, ok, _ in checks if not ok]
        report["failed"] = failed
        status = 0 if not failed else 1
        print(f"\n{len(checks) - len(failed)}/{len(checks)} assertions held. "
              f"{SYNTHETIC_NOTE}. Single host, no competing load: not a production number.")
    except (LoadError, subprocess.SubprocessError, OSError) as exc:
        report["error"] = f"{type(exc).__name__}: {exc}"
        print(f"error: {report['error']}", file=sys.stderr)
    finally:
        out_dir = args.out.parent if args.out else args.root / "load-output"
        out_dir.mkdir(parents=True, exist_ok=True)
        out_path = args.out or out_dir / f"load-{args.mode}-{int(time.time())}.json"
        out_path.write_text(json.dumps(report, indent=2, sort_keys=True), encoding="utf-8", newline="\n")
        print(f"report: {out_path}")
        if not args.keep:
            p3.cleanup(state, args.root)
    return status


if __name__ == "__main__":
    sys.exit(main())
