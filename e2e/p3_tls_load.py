#!/usr/bin/env python3
"""N-5: load and latency verification ON THE TLS CONFIGURATION.

    python e2e/p3_tls_load.py --up [--seconds 120] [--streams 4] [--root DIR] [--keep]

**The gap this closes, and the gap it does not.** Gate 4 prerequisite **N-5** records that there
is *no capacity or latency evidence under TLS*: official exit criterion 9's figures are 3.7-S's,
measured on the **plaintext** loopback listener. This driver measures the TLS listener of the
**same stack** that serves plaintext, so the two numbers are comparable by construction.

**It is NOT criterion 9's T1 → T6 chain, and no figure here may be read as one.** T6 is a
browser paint behind the harness-only `VITE_T6_PROBE`; nothing here opens a browser. What is
measured is **transport and arrival**:

1. **request latency, TLS against plaintext, on one stack** — the same path, the same backend,
   the same moment, so the difference IS the TLS cost and nothing else;
2. **SSE arrival latency over TLS**, from the event's own `retrieved_at` to this host's clock,
   with the shipped `StreamReader`, against AD-8 §3.1's numbers as a **necessary condition**;
3. **the same, under the authorized synthetic `sustained` load mode (20 events/s)** — never
   `peak_a`, never `peak_b`;
4. **the stream does not stall over TLS**, which is the regression guard for the defect 3.7-L
   found: nginx holds `X-Accel-Buffering` in its hidden list, so without `proxy_buffering off`
   on the TLS hop a stream sits in a proxy buffer while `/healthz` and `/latest` still pass.

Nothing is exposed: both listeners are published on host loopback only (**D-16**). No provider
request is made or possible. No default changes, and the stack is removed afterwards.

Exit status: 0 when every check passed, 1 on any failure, 2 on unusable arguments.
"""
from __future__ import annotations

import argparse
import json
import socket
import ssl
import sys
import threading
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "infra" / "scripts"))
sys.path.insert(0, str(REPO / "e2e"))
import p3_load as pl  # noqa: E402  (StreamReader, percentiles, the metrics surface)
import p3_stack as p3  # noqa: E402

LOOPBACK = "127.0.0.1"
HEALTH_PATH = "/api/v1/health"
REQUESTS = 200          # per listener, interleaved so drift cannot favour one
REQUEST_INTERVAL_S = 0.1  # 10 requests/s across both listeners, below the shared 20/s nginx limit
ARRIVAL_BUDGET_MS = pl.BUDGET_MS  # AD-8 §3.1, as a NECESSARY condition only

results: list = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'} {name}{(' — ' + detail) if detail else ''}", flush=True)


def info(message: str) -> None:
    print(f"INFO {message}", flush=True)


def tls_context(ca: Path) -> ssl.SSLContext:
    """A VERIFYING context. Nothing here disables verification."""
    return ssl.create_default_context(cafile=str(ca))


def request_once(port: int, context: ssl.SSLContext | None, token: str) -> float | None:
    """One GET, returning the wall time in ms, or None if it did not answer 200."""
    started = time.perf_counter()
    try:
        raw = socket.create_connection((LOOPBACK, port), timeout=10)
        sock = context.wrap_socket(raw, server_hostname="localhost") if context else raw
        with sock:
            sock.sendall((f"GET {HEALTH_PATH} HTTP/1.1\r\nHost: localhost\r\n"
                          f"Authorization: Bearer {token}\r\nConnection: close\r\n\r\n")
                         .encode())
            chunks = []
            while True:
                part = sock.recv(65536)
                if not part:
                    break
                chunks.append(part)
        head = b"".join(chunks).split(b"\r\n", 1)[0]
        if b"200" not in head:
            return None
        return (time.perf_counter() - started) * 1000
    except OSError:
        return None


def compare_request_latency(state: dict, ca: Path, token: str) -> dict:
    """Interleaved requests on both listeners: the difference is the TLS cost."""
    plain_port, tls_port = state["port"], state["tls"]["port"]
    context = tls_context(ca)
    plain, tls = [], []
    for index in range(REQUESTS):
        # Alternate, and alternate which goes first, so neither listener is systematically
        # measured on a warmer or colder moment.
        order = (("plain", plain), ("tls", tls)) if index % 2 == 0 else (("tls", tls), ("plain", plain))
        for kind, bucket in order:
            value = (request_once(plain_port, None, token) if kind == "plain"
                     else request_once(tls_port, context, token))
            if value is not None:
                bucket.append(value)
            time.sleep(REQUEST_INTERVAL_S)
    return {"plaintext_ms": pl.percentiles(plain), "tls_ms": pl.percentiles(tls)}


def stream_over_tls(state: dict, ca: Path, tokens: list[str], seconds: float, streams: int) -> dict:
    """The shipped StreamReader, over TLS, with a verifying context."""
    url = f"https://localhost:{state['tls']['port']}{pl.STREAM_PATH}"
    context = tls_context(ca)
    stop = threading.Event()
    # Spread readers across fixture identities. The backend allows three streams per user.
    readers = [pl.StreamReader(url, tokens[index % len(tokens)], stop, context=context)
               for index in range(streams)]
    for reader in readers:
        reader.start()
    time.sleep(2)  # the snapshot arrives before the measured window
    started = time.monotonic()
    time.sleep(seconds)
    window = time.monotonic() - started
    stop.set()
    for reader in readers:
        reader.join(timeout=10)
    frames = {key: sum(r.frames[key] for r in readers) for key in readers[0].frames}
    return {"window_s": round(window, 1), "frames": frames,
            "updates_per_reader": [reader.frames["update"] for reader in readers],
            "errors": [r.error for r in readers if r.error],
            "arrival_ms": pl.percentiles([ms for r in readers for ms in r.latencies])}


def run_checks(state: dict, seconds: int, streams: int) -> None:
    work = Path(state["work"])
    ca = Path(state["tls"]["dir"]) / "ca.crt"
    tokens = json.loads((work / "smoke-tokens.json").read_text(encoding="utf-8"))
    token = tokens["analyst"]["token"]
    stream_tokens = [entry["token"] for entry in tokens.values()]
    info(f"plaintext on {state['port']}, TLS on {state['tls']['port']}, CA {ca}")

    # --- 0. both listeners answer, and the TLS one really is TLS (verified against the run's CA).
    record("the TLS listener answers 200 on a VERIFYING connection",
           request_once(state["tls"]["port"], tls_context(ca), token) is not None)
    record("and the plaintext listener still answers, so this is one stack serving both "
           "(criterion 1: the D-24 default is unchanged)",
           request_once(state["port"], None, token) is not None)

    # --- 1. request latency: TLS against plaintext, same stack, interleaved.
    latency = compare_request_latency(state, ca, token)
    plain, tls = latency["plaintext_ms"], latency["tls_ms"]
    record("request latency measured on BOTH listeners, interleaved",
           plain.get("samples", 0) >= REQUESTS * 0.9 and tls.get("samples", 0) >= REQUESTS * 0.9,
           f"plaintext n={plain.get('samples')}, TLS n={tls.get('samples')}")
    if plain and tls:
        info(f"plaintext p50 {plain['p50']} ms, p95 {plain['p95']} ms, p99 {plain['p99']} ms")
        info(f"TLS       p50 {tls['p50']} ms, p95 {tls['p95']} ms, p99 {tls['p99']} ms")
        info(f"TLS cost at p95: {round(tls['p95'] - plain['p95'], 1)} ms "
             "(one new handshake per request: `Connection: close` on every one, which is the "
             "worst case and not what a browser does)")
        # The only defensible threshold: a TLS request must still fit the end-to-end envelope
        # AD-8 §3.1 gives the WHOLE chain. Checked as a necessary condition, never as the chain.
        record("TLS request latency p95 is inside AD-8 §3.1's end-to-end p95 envelope, as a "
               "NECESSARY condition only — this is one request, not T1 to T6",
               tls["p95"] <= ARRIVAL_BUDGET_MS["p95"],
               f"{tls['p95']} ms of {ARRIVAL_BUDGET_MS['p95']} ms")

    # --- 2. SSE arrival over TLS, at the default rate.
    base = stream_over_tls(state, ca, stream_tokens, seconds=min(seconds, 30), streams=streams)
    info(f"TLS stream, default rate: {json.dumps(base['frames'])} in {base['window_s']} s")
    record("the stream does not stall over TLS: updates keep arriving on every reader "
           "(the regression guard for the hidden X-Accel-Buffering header)",
           min(base["updates_per_reader"]) >= 1 and not base["errors"],
           f"updates per reader {base['updates_per_reader']}, errors {base['errors'] or 'none'}")
    if base["arrival_ms"]:
        info(f"arrival over TLS, default rate: {json.dumps(base['arrival_ms'])}")
        record("arrival p95 over TLS is inside AD-8 §3.1's p95, as a NECESSARY condition",
               base["arrival_ms"]["p95"] <= ARRIVAL_BUDGET_MS["p95"],
               f"{base['arrival_ms']['p95']} ms of {ARRIVAL_BUDGET_MS['p95']} ms")

    # --- 3. the authorized synthetic sustained mode: 20 events/s, over TLS.
    pl.set_load_mode(state, "sustained")
    time.sleep(3)
    loaded = stream_over_tls(state, ca, stream_tokens, seconds=seconds, streams=streams)
    info(f"TLS stream, sustained (20/s): {json.dumps(loaded['frames'])} in {loaded['window_s']} s")
    record("under the authorized synthetic sustained load (20 events/s), the TLS stream keeps "
           "delivering on every reader",
           min(loaded["updates_per_reader"]) >= 5 and not loaded["errors"],
           f"updates per reader {loaded['updates_per_reader']}, errors {loaded['errors'] or 'none'}")
    if loaded["arrival_ms"]:
        info(f"arrival over TLS, sustained: {json.dumps(loaded['arrival_ms'])}")
        record("and arrival p95 over TLS under sustained load is inside AD-8 §3.1's p95, as a "
               "NECESSARY condition — NOT criterion 9's T1 to T6, which needs a browser",
               loaded["arrival_ms"]["p95"] <= ARRIVAL_BUDGET_MS["p95"],
               f"{loaded['arrival_ms']['p95']} ms of {ARRIVAL_BUDGET_MS['p95']} ms")
        rate = round(loaded["frames"]["update"] / max(loaded["window_s"], 1) / max(streams, 1), 2)
        info(f"per-reader update rate under sustained load: {rate}/s "
             "(the generator emits 4 pairs per cycle; this is not a producer-rate measurement)")

    # --- 4. nothing was published beyond loopback, read from Docker rather than inferred.
    for port, label in ((state["port"], "plaintext"), (state["tls"]["port"], "TLS")):
        binding = p3.run(p3.compose_args(state) + ["port", "web", "80" if label == "plaintext" else "443"],
                         env=p3.compose_env(state), capture=True, check=False).stdout.strip()
        record(f"the {label} port is published on loopback ONLY, as Docker reports it (D-16)",
               binding.startswith("127.0.0.1:"), binding or "no binding reported")

    print("\nRECORDED FIGURES (single host, runner contention unmeasured):", flush=True)
    print(json.dumps({"request_latency": latency, "stream_default": base.get("arrival_ms"),
                      "stream_sustained": loaded.get("arrival_ms"),
                      "frames_default": base["frames"], "frames_sustained": loaded["frames"]},
                     indent=2, sort_keys=True), flush=True)
    print("NOT criterion 9: T1 to T6 needs the browser probe, which this driver does not use.",
          flush=True)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--project", help="an existing stack started with --tls")
    parser.add_argument("--up", action="store_true", help="start a disposable TLS stack")
    parser.add_argument("--root", type=Path, default=p3.default_root())
    parser.add_argument("--seconds", type=int, default=60, help="the loaded measurement window")
    parser.add_argument("--streams", type=int, default=4)
    parser.add_argument("--keep", action="store_true")
    args = parser.parse_args(argv)
    if bool(args.project) == bool(args.up):
        print("choose exactly one of --project and --up", file=sys.stderr)
        return 2
    if args.seconds < 10 or args.streams < 1:
        print("--seconds must be at least 10 and --streams at least 1", file=sys.stderr)
        return 2

    state = (p3.load_state(args.root, args.project) if args.project
             else p3.up(args.root, tls=True))
    if not state.get("tls"):
        print(f"{state['project']} has no TLS listener: start it with --tls", file=sys.stderr)
        return 2
    try:
        run_checks(state, args.seconds, args.streams)
    except (p3.HarnessError, pl.LoadError, OSError, ssl.SSLError) as error:
        record("the run completed", False, f"{type(error).__name__}: {str(error)[:200]}")
    finally:
        if args.up and not args.keep:
            p3.cleanup(state, args.root)

    failed = [name for name, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} TLS load and latency checks as specified",
          flush=True)
    if failed:
        print(f"RESULT: FAIL ({len(failed)} failing)", flush=True)
        return 1
    print("RESULT: OK", flush=True)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except p3.HarnessError as error:
        print(f"FAIL {error}", file=sys.stderr)
        raise SystemExit(2) from None
