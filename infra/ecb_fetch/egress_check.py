#!/usr/bin/env python3
"""A-7's evidence: what the ECB fetcher can and cannot reach.

Phase 3.3-L, owner decision 1. Run inside the `ecb_private` network, which is
`internal: true`:

    docker compose -f infra/compose.ecb-egress.yaml run --rm egress-check

Every check prints `PASS` or `FAIL` and the run exits non-zero on any failure, in
the shape of `infra/scripts/probe_ingestion_isolation.py`.

**The allowed-path check does not contact the ECB.** Proving that the proxy
admits what its allowlist names is a property of the proxy, so it is proved
against a **second proxy started here with a neutral allowlist**, on a host
inside the Compose network. The real allowed path is exercised exactly once, by
the single authorized fetch (**G-9**) — the one ECB contact this milestone is
permitted, and spending it on a connectivity check would waste it.
"""
from __future__ import annotations

import os
import socket
import subprocess
import sys
import time
from pathlib import Path

PROXY = os.environ.get("ECB_EGRESS_PROXY", "egress-proxy:8888")
ALLOWED = os.environ.get("ECB_EGRESS_ALLOW", "data-api.ecb.europa.eu")
# Phase 3.6-L-partial S5, control G-E8: every real provider host the project has
# an egress instance for appears here, and the one THIS instance allows is
# removed. So each instance proves it **cannot reach the other provider** —
# directly or through its own proxy — which is the property the separate-instance
# design exists for and which nothing asserted before. Deriving the list from
# ALLOWED is what keeps the two instances from needing two scripts, and what
# stops an instance asserting that its own allowed host is refused.
#
# An off-list entry means "THIS instance cannot reach it". It does NOT mean the
# project cannot: `www.gov.uk` is off-list here and allowed on the GOV.UK
# instance, by design.
PROVIDER_HOSTS = ("data-api.ecb.europa.eu", "www.gov.uk")
OFF_LIST = tuple(h for h in ("data.ecb.europa.eu", "example.com", "pypi.org", "1.1.1.1")
                 + PROVIDER_HOSTS if h != ALLOWED)

results: list = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'} {name}{(' — ' + detail) if detail else ''}", flush=True)


def connect(host: str, port: int, timeout: float = 5.0):
    """`(ok, detail)` for a direct TCP connection."""
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True, "connected"
    except socket.gaierror as exc:
        return False, f"name_not_resolved:{exc.args[0]}"
    except OSError as exc:
        return False, f"{exc.__class__.__name__}"


def connect_via_proxy(host: str, proxy: str = PROXY, port: int = 443):
    """`(status_line, detail)` from a CONNECT through `proxy`."""
    proxy_host, _, proxy_port = proxy.rpartition(":")
    try:
        sock = socket.create_connection((proxy_host, int(proxy_port)), timeout=5.0)
    except OSError as exc:
        return None, f"proxy_unreachable:{exc.__class__.__name__}"
    with sock:
        sock.settimeout(5.0)
        try:
            sock.sendall(f"CONNECT {host}:{port} HTTP/1.1\r\nHost: {host}:{port}\r\n\r\n"
                         .encode("ascii"))
            answer = sock.recv(4096)
        except OSError as exc:
            return None, f"handshake_failed:{exc.__class__.__name__}"
    return answer.split(b"\r\n", 1)[0].decode("latin-1", "replace"), ""


def main() -> int:
    # G-E8: which instance this is, printed before anything, so no figure below
    # can be read against the wrong allowlist. The 3.7-L S3 lesson: a check that
    # does not name what it ran against proves less than it appears to.
    print(f"INFO this run is the egress instance allowing {ALLOWED!r} through {PROXY!r}; "
          f"off-list: {', '.join(OFF_LIST)}", flush=True)

    # --- 1. Positive control: the proxy itself is reachable on this network.
    ok, detail = connect(*PROXY.split(":")[0:1] + [int(PROXY.rpartition(":")[2])])
    record("the egress proxy is reachable from the private network", ok, detail)

    # --- 2. No route out at all. The network is `internal: true`, so neither a
    #        name outside Compose nor a bare address may connect.
    for host in OFF_LIST:
        ok, detail = connect(host, 443, timeout=4.0)
        record(f"direct outbound to {host}:443 is impossible", not ok, detail)
    # Including the ALLOWED host: the fetcher may not reach it directly either,
    # only through the proxy. This is the bypass the owner asked to block.
    ok, detail = connect(ALLOWED, 443, timeout=4.0)
    record(f"direct outbound to the allowlisted host {ALLOWED}:443 is impossible",
           not ok, detail)

    # --- 3. The proxy refuses every host but the one on its allowlist.
    for host in OFF_LIST:
        status, detail = connect_via_proxy(host)
        refused = status is not None and " 403 " in status
        record(f"CONNECT {host}:443 through the proxy is refused", refused,
               status or detail)

    # --- 4. The proxy refuses anything that is not CONNECT, and any other port.
    proxy_host, _, proxy_port = PROXY.rpartition(":")
    try:
        with socket.create_connection((proxy_host, int(proxy_port)), timeout=5.0) as sock:
            sock.sendall(b"GET http://example.com/ HTTP/1.1\r\nHost: example.com\r\n\r\n")
            answer = sock.recv(4096).split(b"\r\n", 1)[0].decode("latin-1", "replace")
        record("a plain GET through the proxy is refused", " 403 " in answer, answer)
    except OSError as exc:
        record("a plain GET through the proxy is refused", False, exc.__class__.__name__)
    status, detail = connect_via_proxy(ALLOWED, port=80)
    record(f"CONNECT {ALLOWED}:80 is refused: only 443",
           status is not None and " 403 " in status, status or detail)
    status, detail = connect_via_proxy(ALLOWED, port=22)
    record(f"CONNECT {ALLOWED}:22 is refused", status is not None and " 403 " in status,
           status or detail)

    # --- 5. The allowlist admits what it names. Proved on a SECOND proxy with a
    #        neutral allowlist and a target inside Compose, so the ECB is not
    #        contacted: the mechanism is what is under test, and the real
    #        allowed path is the single authorized fetch.
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(("0.0.0.0", 443))
    listener.listen(1)
    own = socket.gethostname()
    proxy = subprocess.Popen(
        [sys.executable, "-u", "ecb_fetch/egress_proxy.py", "--allow", own, "--port", "8899"],
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        deadline = time.time() + 10
        ready = False
        while time.time() < deadline:
            line = proxy.stdout.readline()
            if line.startswith("PROXY READY"):
                ready = True
                break
        record("a control proxy with a neutral allowlist starts", ready)
        status, detail = connect_via_proxy(own, proxy="127.0.0.1:8899")
        record("CONNECT to a host ON the allowlist is admitted",
               status is not None and " 200 " in status, status or detail)
        status, detail = connect_via_proxy("example.com", proxy="127.0.0.1:8899")
        record("the same proxy still refuses a host off its allowlist",
               status is not None and " 403 " in status, status or detail)
    finally:
        proxy.terminate()
        listener.close()

    # --- 6. No proxy variable smuggles a second route, and no credential is set.
    for name in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy"):
        record(f"{name} is not set", os.environ.get(name) is None,
               "" if os.environ.get(name) is None else "set")
    # `GPG_KEY` is the official python base image's own variable: the public key
    # it verifies the Python tarball against. Named explicitly rather than
    # loosening the pattern, so a real credential still trips the check.
    BASE_IMAGE_VARIABLES = {"GPG_KEY", "ECB_EGRESS_ALLOW"}
    suspicious = sorted(k for k in os.environ
                        if any(word in k.upper() for word in ("TOKEN", "SECRET", "PASSWORD", "KEY"))
                        and k.upper() not in BASE_IMAGE_VARIABLES)
    record("no credential-like variable is present in the fetcher's environment",
           not suspicious, ",".join(suspicious))

    # --- 7. Phase 3.7-L S3: WHICH container this ran in.
    # Every check above is made from inside the container, by this process — the
    # point A-9 T-5 asks for, and the reason it is not an external probe. What
    # was missing is that it ran in the `egress-check` container rather than the
    # one the adapter runs in. The `egress-check-service` service in
    # infra/compose.ecb-egress.yaml mounts the SHIPPED adapter package, exactly
    # as `ecb-fetch` does, so this reports which of the two is present instead
    # of leaving it to the reader.
    # "Ran inside the container" is true of this process by construction, so it is stated and
    # NOT counted: a check that cannot fail is not evidence. What CAN fail, and is the fact S3
    # needs, is that the container is the one the adapter runs in. That check exists only in
    # the `egress-check-service` service, so the pre-existing `egress-check` run is unchanged.
    adapter_present = any((Path(p) / "cbdc_ingestion" / "adapters" / "ecb_fx.py").is_file()
                          for p in ("/work", "."))
    print("INFO every check above was made from INSIDE this container, by this process, not by "
          "an external probe", flush=True)
    # In the service container the mount is REQUIRED, so its absence is a FAIL rather than a
    # missing line: a typo in the compose target would otherwise leave the run green with the
    # claim silently dropped. CBDC_S3_SERVICE_CONTAINER is set by that service and nothing else.
    if os.environ.get("CBDC_S3_SERVICE_CONTAINER") == "1":
        record("S3: this is the SERVICE container, and the shipped adapter package IS mounted "
               "here, so the confinement is asserted where a request would be made",
               adapter_present,
               "the adapter package is missing: check the bind in compose.ecb-egress.yaml"
               if not adapter_present else "")
    elif adapter_present:
        record("S3: the shipped adapter package is mounted here, so the confinement is asserted "
               "where a request would be made", True)
    else:
        print("INFO the adapter package is NOT mounted here, so this run says nothing about the "
              "service container: use the `egress-check-service` service for S3", flush=True)

    # --- 8. G-E8's configuration leg. The other provider's host is covered by
    #        checks 2 and 3 above, which now include it; what remains is that
    #        this instance allows EXACTLY ONE host, so a second could not have
    #        been smuggled into the proxy's arguments.
    #
    #        The leg that CANNOT be checked here: "this instance's own host is
    #        still admitted through its own proxy" would require a real CONNECT
    #        to the provider, which is a provider request. It is not made (Z-6),
    #        so the admitting behaviour stays proved against the control proxy in
    #        check 5, on a host inside the network.
    record("this instance names exactly one allowlisted host",
           bool(ALLOWED) and "," not in ALLOWED and " " not in ALLOWED, ALLOWED)
    record(f"the other provider host(s) are off-list for this instance: "
           f"{', '.join(h for h in PROVIDER_HOSTS if h != ALLOWED)}",
           all(h in OFF_LIST for h in PROVIDER_HOSTS if h != ALLOWED))

    failed = [name for name, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} egress checks as specified", flush=True)
    if failed:
        print(f"RESULT: FAIL ({len(failed)} failing)", flush=True)
        return 1
    print("RESULT: OK", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
