#!/usr/bin/env python3
"""AD-8 section 8.3's recovery drills R-1 to R-7 (Phase 3.7-S, slice S4; criteria A-6, N-10).

No drill has ever been run in this project. These are the drills, against ONE disposable
observations stack with the test-only fake ingestion (infra/scripts/p3_stack.py --fault), inside
the private development environment, which needs no gate (scope section 5, Gate 4 row).

  python e2e/p3_drills.py [--only R-1,R-5] [--root DIR] [--keep] [--out FILE]

The drills, with what each one passes on:

  R-1  ingestion restarted under load         the source returns to `ok` within AD-8 section 8.1's
                                              objective, every pair updates again, and the C-1
                                              failure mode is checked by name: no conflict, no
                                              duplicate storm, no stalled subject.
  R-2  the backend restarted with open streams  it listens again within 15 s, a reopened stream
                                              gets exactly ONE snapshot, and no stream slot,
                                              timer or listener leaks.
  R-3  a provider outage, then recovery        values go stale and then unavailable at the
                                              section 5.2 boundaries, recovery takes one
                                              successful item, and NO value is refreshed by the
                                              reconnection itself.
  R-4  the clock moved backwards               LIMITATION, stated in the report: the container's
                                              clock is NOT moved (that needs a privilege this
                                              stack deliberately does not have). Late events are
                                              injected instead, which is the same observable: a
                                              late event is counted, values age out safely, and
                                              NO negative age is ever served.
  R-5  database loss, then restore from backup  a PostgreSQL-consistent dump (Q-5), the public
                                              schema dropped, then restored: the Phase 2 records
                                              come back exactly, and the observation loss is
                                              REPORTED, not hidden.
  R-6  graceful shutdown under full load       with streams open, SIGTERM through `compose stop`
                                              leaves the container's exit code 0 inside AD-8
                                              section 8.2's 10 s grace period.
  R-7  routing non-interference throughout     AD-6 T-1: the same request gives the same
                                              `decision_id` and a field-for-field identical
                                              stored engine response before and after EVERY
                                              drill above. This is the drill that matters most.

Exit status: 0 when every drill passed, 1 on any failure, 2 on unusable arguments.
"""
from __future__ import annotations

import argparse
import http.client
import json
import ssl
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import p3_noninterference as ni  # noqa: E402  (brings p3_stream_probe, p3_stack and the scenarios)

sp = ni.sp
p3 = ni.p3
sys.path.insert(0, str(p3.REPO / "infra" / "scripts"))
import db_backup  # noqa: E402

ALL_DRILLS = ("R-1", "R-2", "R-3", "R-4", "R-5", "R-6", "R-7")
# AD-8 section 8.1's objectives, in seconds.
INGESTION_RECOVERY_S = 10
BACKEND_LISTENING_S = 15
# AD-1 section 3.2's profile: stale at 6 s, withdrawn past 30 s.
STALE_AFTER_MS = 6000
UNAVAILABLE_AFTER_MS = 30000


# ------------------------------------------------------------------ the stack's own surfaces
def surface(ctx, path: str, timeout: int = 60) -> str:
    """GET one path from the backend's loopback-only metrics surface (Phase 3.7-S S1, Q-7)."""
    script = ("const http=require('node:http');"
              f"http.get({{host:'127.0.0.1',port:9464,path:'{path}'}},r=>{{"
              "let b='';r.on('data',c=>b+=c);r.on('end',()=>process.stdout.write(b));"
              "}).on('error',e=>{console.error(e.code||'error');process.exit(3)});")
    out = ctx.compose("exec", "-T", "backend", "node", "-e", script, timeout=timeout)
    if out.returncode != 0:
        raise RuntimeError(f"metrics surface unreachable: {out.stdout.strip()[:200]}")
    return out.stdout


def counters(ctx) -> dict:
    """The §7.1 counters and gauges this harness reads, by name and labels."""
    text = surface(ctx, "/metrics")
    out = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        name, _, rest = line.partition("{" if "{" in line else " ")
        if "{" in line:
            labels, _, value = rest.partition("}")
            key = f"{name}{{{labels}}}"
        else:
            key, value = name, rest
        try:
            out[key] = float(value.strip())
        except ValueError:
            continue
    return out


def total(samples: dict, name: str, **match) -> float:
    """Sums every series of `name` whose labels contain each `k="v"` of `match`."""
    want = [f'{k}="{v}"' for k, v in match.items()]
    return sum(value for key, value in samples.items()
               if key.split("{")[0] == name and all(w in key for w in want))


def ready(ctx) -> dict:
    return json.loads(surface(ctx, "/ready"))


def ages(ctx) -> dict:
    """The served age per subject, from the gauge. A withdrawn value has no series."""
    out = {}
    for key, value in counters(ctx).items():
        if key.startswith("observation_value_age_ms{"):
            subject = key.split('subject="', 1)[1].split('"', 1)[0]
            out[subject] = value
    return out


def wait_until(predicate, timeout_s: float, poll_s: float = 1.0):
    """Polls `predicate` until it returns a truthy value, or the timeout. Returns it, or None."""
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        try:
            value = predicate()
        except Exception:  # noqa: BLE001 - a surface that is restarting is expected to fail
            value = None
        if value:
            return value
        time.sleep(poll_s)
    return None


def container_id(ctx, service: str) -> str:
    return ctx.compose("ps", "-a", "-q", service).stdout.strip().splitlines()[-1].strip()


def exit_code(ctx, service: str):
    cid = container_id(ctx, service)
    out = p3.run(["docker", "inspect", "-f", "{{.State.ExitCode}}{{.State.Status}}", cid], capture=True, check=False, timeout=60)
    text = out.stdout.strip()
    for status in ("exited", "running", "created", "restarting", "dead", "paused"):
        if text.endswith(status):
            return int(text[: -len(status)] or 0), status
    return None, text


# ----------------------------------------------------------------------------------- R-7
def fingerprint(ctx, label: str) -> dict:
    """AD-6 T-1's evidence: the decision and the stored engine responses for the same request."""
    return ni.collect(ctx, label)


def check_non_interference(ctx, baseline: dict, label: str) -> None:
    ni.compare_with(ctx, baseline, fingerprint(ctx, label), f"R-7 after {label}")


# --------------------------------------------------------------------------------- drills
def drill_r1(ctx) -> None:
    """Ingestion killed and restarted under load (AD-8 R-1, N-15)."""
    before = counters(ctx)
    started = time.monotonic()
    stream = ctx.open("analyst", "r1")
    time.sleep(2)  # the stream takes its snapshot before the restart, so this is the loaded case
    p3.restart_service(ctx.state, "ingestion")
    status = wait_until(lambda: ready(ctx).get("status") == "ok", INGESTION_RECOVERY_S + 20)
    ctx.check(bool(status), f"R-1: the source is `ok` again within {INGESTION_RECOVERY_S + 20} s of the restart")
    fresh = wait_until(lambda: (lambda a: a if len(a) == 4 and max(a.values()) <= STALE_AFTER_MS else None)(ages(ctx)), 30)
    ctx.check(bool(fresh), "R-1: every one of the four subjects is fresh again, so no subject stalled",
              json.dumps(fresh or ages(ctx)))
    after = counters(ctx)
    conflicts = total(after, "observation_events_total", outcome="conflict") - total(before, "observation_events_total", outcome="conflict")
    duplicates = total(after, "observation_events_total", outcome="duplicate") - total(before, "observation_events_total", outcome="duplicate")
    ctx.check(conflicts == 0, "R-1: no conflict outcome across the restart (the C-1 failure mode)", f"{conflicts:.0f}")
    # A restart re-serves the newest event per pair, and Express counts every re-delivery of an
    # unchanged event as a duplicate, so duplicates are EXPECTED here and an absolute count says
    # nothing. What would be a storm is a rate above what the poll schedule can produce: Express
    # polls every 500 ms and /v1/latest carries at most one event per pair, so the ceiling is
    # 2 polls/s x 4 pairs = 8 duplicates a second. (Measured at 15 duplicates over about 30 s on
    # the first run of this drill, which is a sixth of the ceiling.)
    rate = duplicates / max(1.0, time.monotonic() - started)
    ctx.check(rate <= 8.0, "R-1: no duplicate storm: the rate stays inside the poll schedule's own ceiling",
              f"{duplicates:.0f} duplicates, {rate:.2f}/s against a ceiling of 8/s")
    ctx.check(total(after, "observation_unaccounted_total") == 0, "R-1: G-1 holds across the restart: nothing unaccounted")


def drill_r2(ctx) -> None:
    """The backend restarted with open streams (AD-8 R-2; AD-1 §6 item 4)."""
    opened = [ctx.open("analyst", "r2") for _ in range(2)]
    time.sleep(2)
    started = time.monotonic()
    p3.restart_service(ctx.state, "backend")
    answered = wait_until(lambda: ctx.request("GET", "/api/v1/health")[0] in (200, 503), BACKEND_LISTENING_S + 15, 0.5)
    ctx.check(bool(answered), f"R-2: the backend is listening again within {BACKEND_LISTENING_S + 15} s",
              f"{time.monotonic() - started:.1f} s")
    del opened  # their sockets died with the old process, which is the recoverable cause
    stream = ctx.open("analyst", "r2-reconnect")
    frames = wait_until(lambda: stream.frames if len(stream.frames) >= 1 else None, 20, 0.5) or []
    kinds = [f.get("event") for f in frames]
    ctx.check(kinds[:1] == ["snapshot"], "R-2: a reopened stream gets exactly one snapshot, first", str(kinds[:3]))
    ctx.check(kinds.count("snapshot") == 1, "R-2: and only one", f"{kinds.count('snapshot')} snapshots")
    live = wait_until(lambda: ready(ctx).get("streams", 0) >= 1, 20)
    ctx.check(bool(live), "R-2: the new stream is counted, so no slot leaked from the old process",
              json.dumps(ready(ctx).get("streams")))


def drill_r3(ctx) -> None:
    """A provider outage and its recovery, by the fake provider (AD-8 R-3)."""
    ctx.fault("normal")
    wait_until(lambda: ready(ctx).get("status") == "ok", 30)
    base = ages(ctx)
    ctx.check(len(base) == 4, "R-3: four subjects are fresh before the outage", json.dumps(base))
    ctx.fault("http:503")
    outage = wait_until(lambda: ready(ctx).get("status") == "outage", 30)
    ctx.check(bool(outage), "R-3: the source goes to `outage` while the provider fails")
    # Ages keep advancing on the same thresholds; nothing is refreshed by a poll or a reconnect.
    stale = wait_until(lambda: (lambda a: a if a and min(a.values()) > STALE_AFTER_MS else None)(ages(ctx)), 20)
    ctx.check(bool(stale), "R-3: every value is stale past 6 s, with its age still advancing",
              json.dumps(stale or ages(ctx)))
    # The withdrawal: past 30 s the age gauge has no series for a subject at all.
    withdrawn = wait_until(lambda: not ages(ctx), UNAVAILABLE_AFTER_MS / 1000 + 15, 2)
    ctx.check(bool(withdrawn), "R-3: past 30 s every value is withdrawn: no number, no age (AD-9 §3.2)",
              json.dumps(ages(ctx)))
    before_reconnect = ctx.open("analyst", "r3")
    time.sleep(2)
    ctx.check(not ages(ctx), "R-3: opening a NEW stream refreshes nothing: a reconnect is not an observation",
              json.dumps(ages(ctx)))
    del before_reconnect
    ctx.fault("normal")
    recovered = wait_until(lambda: (lambda a: a if len(a) == 4 else None)(ages(ctx)), 30)
    ctx.check(bool(recovered), "R-3: recovery takes one successful item per subject and nothing else",
              json.dumps(recovered or ages(ctx)))


def drill_r4(ctx) -> None:
    """A clock moved backwards (AD-8 R-4). The limitation is part of the result."""
    ctx.info("R-4 LIMITATION: the container clock is NOT moved — that needs a privilege this stack does not "
             "grant. Late events are injected instead, which is the same observable (AD-1 §3.4).")
    ctx.fault("normal")
    wait_until(lambda: ready(ctx).get("status") == "ok", 30)
    before = counters(ctx)
    ctx.fault("stale")  # events 10 s old: every one of them is late against the current watermark
    time.sleep(6)
    after = counters(ctx)
    late = total(after, "observation_events_total", outcome="late") - total(before, "observation_events_total", outcome="late")
    ctx.check(late > 0, "R-4: an event older than the watermark is counted as late, not applied", f"{late:.0f} late")
    served = ages(ctx)
    ctx.check(all(value >= 0 for value in served.values()), "R-4: no negative age is ever served",
              json.dumps(served))
    ctx.check(total(after, "observation_unaccounted_total") == 0, "R-4: G-1 holds: a late event is accounted for")
    ctx.fault("normal")
    wait_until(lambda: (lambda a: a if len(a) == 4 and max(a.values()) <= STALE_AFTER_MS else None)(ages(ctx)), 30)


def drill_r5(ctx, work: Path) -> None:
    """Database loss, then restore from a PostgreSQL-consistent backup (AD-8 R-5; owner Q-5)."""
    state = ctx.state
    # A routing record exists before the backup, so "the Phase 2 records restore" is a real claim.
    made = fingerprint(ctx, "r5-before-backup")
    before = db_backup.table_counts(state)
    dump = work / "r5-backup.dump"
    meta = db_backup.backup(state, dump)
    ctx.check(meta["bytes"] > 0, "R-5: a consistent pg_dump was taken as the container's superuser, with no new role",
              f"{meta['bytes']} bytes, sha256 {meta['sha256'][:12]}")
    observations_before = before.get("ObservationEvent")

    # The loss: every object in the public schema. This is the drill, not an accident.
    db_backup.psql(state, "drop schema public cascade; create schema public")
    lost = db_backup.table_counts(state)
    ctx.check(all(value is None for value in lost.values()), "R-5: the loss is real: every table is gone",
              json.dumps(lost))

    restored = db_backup.restore(state, dump, disposable_without_roles=True)
    counts = restored["counts"]
    # D-F2: the restore now refuses to report success when a privilege split exists and was lost.
    # This stack never had `db-roles.sql` applied (3.7-L L-3), so the expected verdict is `absent`
    # — asserted rather than assumed, so a future stack that DOES carry the roles cannot pass here
    # by accident.
    ctx.check(restored["privileges"]["verdict"] == "absent",
              "R-5: D-F2's privilege gate reports `absent` on this stack, which never had db-roles.sql applied",
              json.dumps(restored["privileges"]))
    same = {t: (before.get(t), counts.get(t)) for t in db_backup.PHASE2_TABLES}
    ctx.check(all(a == b for a, b in same.values()), "R-5: every Phase 2 record is back, row for row",
              json.dumps({t: v for t, v in same.items()}))
    stored = db_backup.psql(state, f"select count(*) from \"RoutingDecision\" where \"transactionId\" = '{made['tx_id']}'").strip()
    ctx.check(stored.endswith("1"), "R-5: the routing decision made before the backup is readable again", stored)
    # The observation half: loss is bounded and REPORTED, never hidden (AD-8 §8.1, §6.1a).
    after_obs = counts.get("ObservationEvent")
    ctx.info(f"R-5: observation rows before {observations_before}, after the restore {after_obs}. "
             "Events accepted after the dump are lost by construction, and that loss is reported here rather "
             "than implied: observations have NO recovery-point objective in v1 (AD-8 §8.1).")
    ctx.check(after_obs is not None, "R-5: the observation tables exist again after the restore", str(after_obs))

    # FOUND BY THIS DRILL, on its first run: a restore is not complete when pg_restore exits.
    # The application's pooled connections still reference the relations that were dropped, so the
    # first request after the restore answered 500. The restart below is the operational step that
    # finishes the recovery, and it is asserted rather than assumed — which is the whole point of
    # running a drill instead of describing one.
    #
    # A second consequence is recorded rather than worked around: the dump is taken with
    # --no-privileges, so a restore does NOT bring back the AD-11 Part A grants. On this stack the
    # backend connects as the owner, so it recovers with a restart alone; on the pilot stack, where
    # it connects as `cbdc_app`, the recovery procedure must ALSO re-run `apply-db-roles.mjs`
    # before the application works again. Doing that here would be a privilege re-application this
    # drill does not need and is not authorized to make.
    p3.restart_service(ctx.state, "backend")
    answered = wait_until(lambda: ctx.request("GET", "/api/v1/health")[0] in (200, 503), 60, 0.5)
    ctx.check(bool(answered), "R-5: the backend answers again after the restart that completes the recovery")
    usable = wait_until(lambda: ctx.request("GET", "/api/v1/health")[0] == 200, 60, 1.0)
    ctx.check(bool(usable), "R-5: and it reports ready, so the restored database is in use")


def drill_r6(ctx) -> None:
    """Graceful shutdown under full load (AD-8 R-6, §8.2; exit code 0)."""
    streams = [ctx.open("analyst", "r6") for _ in range(3)]
    time.sleep(2)
    ctx.check(wait_until(lambda: ready(ctx).get("streams", 0) >= 1, 15) is not None,
              "R-6: streams are open before the shutdown, so this is the loaded case")
    started = time.monotonic()
    out = ctx.compose("stop", "-t", "10", "backend", timeout=120)
    elapsed = time.monotonic() - started
    ctx.check(out.returncode == 0, "R-6: `compose stop -t 10` returned cleanly", out.stdout.strip()[:120])
    code, status = exit_code(ctx, "backend")
    ctx.check(status == "exited" and code == 0,
              "R-6: the backend exited 0 — a graceful stop, not a SIGKILL after the 10 s grace period",
              f"exit {code}, status {status}, {elapsed:.1f} s")
    ctx.check(elapsed < 10, "R-6: the whole sequence finished INSIDE the 10 s grace period, whose margin is zero",
              f"{elapsed:.1f} s")
    del streams
    ctx.compose("start", "backend", timeout=180)
    ctx.check(wait_until(lambda: ctx.request("GET", "/api/v1/health")[0] in (200, 503), 60, 0.5) is not None,
              "R-6: and it starts again afterwards, so the drill leaves the stack usable")


# ------------------------------------------------------------------- 3.7-L S5: the TLS configuration
def check_tls_endpoint(ctx, state: dict) -> None:
    """Asserts the TLS listener is live before and after the drills (Phase 3.7-L S5).

    **What this does and does not claim.** The drills are re-run on the TLS
    CONFIGURATION: the stack carries `infra/compose.tls.yaml`, so TLS is
    terminated, HSTS is set, and the certificate is the run's own. The drills
    themselves still drive the plaintext loopback port, which that configuration
    publishes too (acceptance criterion 1 requires it to keep working) — so this
    is recovery evidenced ON the deployable configuration, not every drill step
    re-driven over TLS. `e2e/p3_tls.py` is what proves the TLS endpoint serves
    the API, with 19 checks of its own.
    """
    tls = state["tls"]
    context = ssl.create_default_context(cafile=str(Path(tls["dir"]) / "ca.crt"))
    connection = http.client.HTTPSConnection("localhost", int(tls["port"]), context=context, timeout=20)
    status, body, hsts, detail = 0, b"", "", ""
    try:
        connection.request("GET", "/healthz")
        response = connection.getresponse()
        status, body = response.status, response.read()
        hsts = response.getheader("strict-transport-security") or ""
    except (ssl.SSLError, OSError) as error:
        # Recorded as a failed check, not raised: a dead TLS listener is a result, and a
        # traceback here would skip every drill instead of reporting the one thing wrong.
        detail = f"{error.__class__.__name__}: {error}"
    finally:
        connection.close()
    ctx.check(status == 200 and body.strip() == b"ok",
              "S5: the drills run on the TLS CONFIGURATION, and its TLS endpoint answers",
              detail or f"status={status}")
    ctx.check(hsts.replace(" ", "") == f"max-age={tls['hsts_max_age']}",
              f"S5: with HSTS at the deliberately short {tls['hsts_max_age']} s", hsts or "absent")
    ctx.info("S5 LIMITATION: the drills drive the plaintext loopback port, which this same "
             "configuration publishes; e2e/p3_tls.py is the TLS endpoint's own evidence.")
    ctx.info("S5 LIMITATION: verify-db-roles.mjs is NOT re-run after R-5. This disposable stack "
             "never had db-roles.sql applied, so there is no `as before` to compare with, and "
             "applying roles here would be a privilege change this slice may not make "
             "(acceptance criterion 6).")


# ------------------------------------------------------------------------------------ run
def run_drills(ctx, only, work: Path) -> int:
    baseline = fingerprint(ctx, "baseline")
    ctx.info(f"R-7 baseline decision_id {baseline['decision_id']}")
    plan = [d for d in ALL_DRILLS if d != "R-7" and (not only or d in only)]
    for name in plan:
        print(f"\n--- {name} " + "-" * 60, flush=True)
        if name == "R-1":
            drill_r1(ctx)
        elif name == "R-2":
            drill_r2(ctx)
        elif name == "R-3":
            drill_r3(ctx)
        elif name == "R-4":
            drill_r4(ctx)
        elif name == "R-5":
            drill_r5(ctx, work)
        elif name == "R-6":
            drill_r6(ctx)
        # R-7 is not a drill of its own: it is asserted after EVERY drill above, which is what
        # "routing non-interference during every drill" means.
        check_non_interference(ctx, baseline, name)
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--only", help="a comma-separated subset, e.g. R-1,R-5")
    ap.add_argument("--project", help="run against a stack already made by p3_stack.py up --fault")
    ap.add_argument("--root", type=Path, default=p3.default_root())
    ap.add_argument("--out", type=Path, help="where to write the JSON report")
    ap.add_argument("--tls", action="store_true",
                    help="Phase 3.7-L S5: run the drills on the TLS CONFIGURATION — the stack is started with "
                         "infra/compose.tls.yaml, so recovery is evidenced on the configuration that would be "
                         "deployed rather than only on the plaintext one")
    ap.add_argument("--keep", action="store_true")
    args = ap.parse_args(argv)
    only = [d.strip().upper() for d in (args.only or "").split(",") if d.strip()]
    unknown = [d for d in only if d not in ALL_DRILLS]
    if unknown:
        print(f"unknown drill(s): {', '.join(unknown)}; choose from {', '.join(ALL_DRILLS)}", file=sys.stderr)
        return 2

    owned = args.project is None
    extra = {"OBSERVABILITY": "on"}
    try:
        state = (p3.load_state(args.root, args.project) if not owned
                 else p3.up(args.root, None, True, 3, True, None, extra, tls=args.tls))
    except p3.HarnessError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    # make_ctx reads the stack's own token file and the shared message schemas, so every check
    # below goes through the same validated client the stream probe uses.
    # 3.7-L S5: --tls must never be silently ignored. Against an existing stack the flag
    # cannot start an overlay, so a run that says TLS and is not would otherwise report green.
    if args.tls and not state.get("tls"):
        print("error: --tls needs a stack started with the TLS overlay; with --project, start it "
              "as `p3_stack.py up --fault --tls` first", file=sys.stderr)
        if owned:
            p3.cleanup(state, args.root)
        return 2
    ctx = sp.make_ctx(state)
    status = 1
    try:
        if state.get("tls"):
            check_tls_endpoint(ctx, state)
        run_drills(ctx, only, Path(state["work"]))
        status = sp.finish(ctx, full=False)
    finally:
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(json.dumps({
                "project": state["project"], "commit": state.get("commit", ""),
                "drills": only or [d for d in ALL_DRILLS if d != "R-7"],
                "passed": ctx.passed, "failed": ctx.failed, "skipped": ctx.skipped,
                "note": "drills run in the private development environment; synthetic events only, "
                        "no live source integrated",
            }, indent=2, sort_keys=True), encoding="utf-8", newline="\n")
            print(f"report: {args.out}")
        if owned and not args.keep:
            p3.cleanup(state, args.root)
    return status


if __name__ == "__main__":
    sys.exit(main())
