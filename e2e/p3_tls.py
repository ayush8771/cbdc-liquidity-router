#!/usr/bin/env python3
"""Phase 3.7-L S1: TLS and HSTS on the private endpoint, verified end to end.

    python e2e/p3_tls.py [--project NAME | --up] [--root DIR] [--keep]

This is 3.7-S's deferred **S6** (its owner decision Q-3 put it here), and it
closes **E-7** and **M-7**. It brings up ONE disposable observations stack with
`infra/compose.tls.yaml`, whose certificate is generated at run time outside the
checkout, and then asserts, on a real TLS connection:

* the API answers over TLS, with the certificate the run generated;
* **HSTS is set and DELIBERATELY SHORT** — 60 s, because `127.0.0.1` is shared
  with every other local project and a production-length `max-age` there is a
  self-inflicted outage for unrelated work (**BL-7**);
* no `includeSubDomains` and no `preload`: both would reach past this endpoint;
* every header the plaintext server sets is still set over TLS, and **exactly
  once** — nginx REPLACES rather than merges `add_header`, so a hop that forgot
  to restate them would silently serve none;
* verification is real: a client that does not trust the run's CA cannot
  connect, and TLS 1.1 is refused;
* **the plaintext path still works and carries no HSTS**, which is acceptance
  criterion 1 — the D-24 default must be unchanged.

Nothing is exposed: both listeners are published on host loopback only, as
`infra/compose.yaml` already did (D-16; Gate 4 stays CLOSED and is not needed
for private work, as `PHASE3_37S_EXIT.md` §7.1 records).

Exit status: 0 when every check passed, 1 on any failure, 2 on unusable
arguments.
"""
from __future__ import annotations

import argparse
import http.client
import json
import socket
import ssl
import subprocess
import time
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "infra" / "scripts"))
import p3_stack as p3  # noqa: E402

LOOPBACK = "127.0.0.1"
# Set once on the TLS server, and nowhere else, so each must appear exactly once.
EXPECTED_HEADERS = (
    "strict-transport-security",
    "x-content-type-options",
    "x-frame-options",
    "referrer-policy",
    "permissions-policy",
    "content-security-policy",
)

results: list = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'} {name}{(' — ' + detail) if detail else ''}", flush=True)


def tls_context(ca: Path | None, *, only_version=None) -> ssl.SSLContext:
    """A VERIFYING context. Nothing here ever disables verification.

    `only_version` pins BOTH bounds. Setting the maximum alone leaves the default minimum of
    TLS 1.2 in place, so min > max and OpenSSL refuses locally before a byte is sent — which
    is how the first version of the TLS 1.1 check below passed without testing the server at
    all.
    """
    context = ssl.create_default_context(cafile=None if ca is None else str(ca))
    if only_version is not None:
        context.minimum_version = only_version
        context.maximum_version = only_version
        # Without this the local OpenSSL refuses first with NO_CIPHERS_AVAILABLE — its default
        # security level offers nothing a pre-1.2 handshake can use — and the check would again
        # be asserting the client. Lowering it here lets a real old ClientHello go out, so the
        # refusal that follows is the SERVER's. Nothing about verification is touched: the
        # certificate is still checked against the CA, and this context is used by one check.
        try:
            context.set_ciphers("DEFAULT:@SECLEVEL=0")
        except ssl.SSLError:
            pass
    return context


def exec_in_web(state: dict, command: list) -> str:
    """Runs a command in the stack's web container and returns its output."""
    done = subprocess.run(p3.compose_args(state) + ["exec", "-T", "web", *command],
                          cwd=p3.REPO, env=p3.compose_env(state), capture_output=True, text=True)
    return done.stdout


def exec_compose_port(state: dict, container_port: int) -> str:
    """The host binding Docker reports for a container port, e.g. `127.0.0.1:8443`."""
    done = subprocess.run(p3.compose_args(state) + ["port", "web", str(container_port)],
                          cwd=p3.REPO, env=p3.compose_env(state), capture_output=True, text=True)
    return done.stdout.strip()


def host_addresses() -> list:
    """Every IPv4 address this host answers on, by name resolution."""
    try:
        return sorted({info[4][0] for info in socket.getaddrinfo(socket.gethostname(), None,
                                                                 socket.AF_INET)})
    except socket.gaierror:
        return []


def stream_over_tls(port: int, ca: Path, token: str, *, seconds: float = 20.0) -> list:
    """The SSE event names that arrive over TLS within `seconds`.

    This exists because the TLS hop had to be told `proxy_buffering off`: the backend sends
    `X-Accel-Buffering: no`, but nginx holds that header in its built-in hidden list, so the
    inner hop consumes it and the outer one never sees it. Without the directive a stream sits
    in a proxy buffer, and `/healthz` and `/latest` pass while the stream silently stalls.
    """
    context = tls_context(ca)
    names: list = []
    with socket.create_connection((LOOPBACK, port), timeout=20) as raw:
        with context.wrap_socket(raw, server_hostname="localhost") as tls:
            request = "\r\n".join([
                "GET /api/rt/v1/observations/stream HTTP/1.1",
                "Host: localhost",
                f"Authorization: Bearer {token}",
                "Accept: text/event-stream",
                "", "",
            ])
            tls.sendall(request.encode("ascii"))
            tls.settimeout(seconds)
            deadline = time.time() + seconds
            buffer = b""
            while time.time() < deadline and len(names) < 2:
                try:
                    chunk = tls.recv(4096)
                except (ssl.SSLError, OSError):
                    break
                if not chunk:
                    break
                buffer += chunk
                # Each complete line is consumed, never re-scanned. Re-scanning the whole
                # buffer counted ONE event twice, which would have satisfied "two events
                # arrived" with a single snapshot — the vacuous pass this check exists to
                # rule out.
                while b"\n" in buffer:
                    line, _, buffer = buffer.partition(b"\n")
                    if line.startswith(b"event:"):
                        names.append(line.split(b":", 1)[1].strip().decode("latin-1"))
    return names[:2]


def negotiated_version(port: int, ca: Path):
    """The protocol the server actually agreed to, read from the live socket."""
    context = tls_context(ca)
    with socket.create_connection((LOOPBACK, port), timeout=20) as raw:
        with context.wrap_socket(raw, server_hostname="localhost") as tls:
            return tls.version()


def get(port: int, path: str, *, context: ssl.SSLContext | None = None, token: str | None = None):
    """One request. Returns (status, headers as a list of pairs, body)."""
    if context is None:
        connection = http.client.HTTPConnection(LOOPBACK, port, timeout=20)
    else:
        # The certificate names `localhost`, so that is the name verified; the
        # connection itself still goes to the loopback address.
        connection = http.client.HTTPSConnection("localhost", port, context=context, timeout=20)
    try:
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        connection.request("GET", path, headers=headers)
        response = connection.getresponse()
        return response.status, response.getheaders(), response.read()
    finally:
        connection.close()


def run_checks(state: dict) -> None:
    tls = state.get("tls")
    if not tls:
        raise p3.HarnessError("this stack has no TLS listener: start it with p3_stack.py up --tls")
    ca = Path(tls["dir"]) / "ca.crt"
    port = int(tls["port"])
    plain = int(state["port"])
    tokens = json.loads((Path(state["work"]) / "smoke-tokens.json").read_text(encoding="utf-8"))
    analyst = tokens["analyst"]["token"]

    # --- 1. TLS works, and the certificate is the run's own.
    status, headers, body = get(port, "/healthz", context=tls_context(ca))
    record("the private endpoint answers over TLS, with the certificate this run generated",
           status == 200 and body.strip() == b"ok", f"status={status}")

    index = {name.lower(): value for name, value in headers}
    counts = {name.lower(): 0 for name, _ in headers}
    for name, _ in headers:
        counts[name.lower()] += 1

    # --- 2. HSTS, and its deliberate shortness.
    hsts = index.get("strict-transport-security", "")
    record("HSTS is set on the TLS response", hsts != "", hsts or "absent")
    record(f"its max-age is the deliberately short {tls['hsts_max_age']} s, not a production value",
           hsts.replace(" ", "") == f"max-age={tls['hsts_max_age']}", hsts)
    record("and it claims nothing beyond this endpoint: no includeSubDomains, no preload",
           "includesubdomains" not in hsts.lower() and "preload" not in hsts.lower(), hsts)

    # --- 3. Every header the plaintext server sets is restated here, once each.
    for name in EXPECTED_HEADERS:
        record(f"{name} is present over TLS and set exactly once",
               counts.get(name, 0) == 1, f"{counts.get(name, 0)} copies")
    record("the CSP is byte-identical to the plaintext server's",
           index.get("content-security-policy") == {k.lower(): v for k, v in get(plain, "/healthz")[1]}
           .get("content-security-policy"),
           index.get("content-security-policy", "")[:40])

    # --- 4. The verification is real, not opportunistic.
    try:
        get(port, "/healthz", context=tls_context(None))
        record("a client that does not trust this run's CA is REFUSED", False, "it connected")
    except ssl.SSLCertVerificationError as exc:
        record("a client that does not trust this run's CA is REFUSED", True, exc.verify_message or "")
    except OSError as exc:
        record("a client that does not trust this run's CA is REFUSED", False,
               f"it failed, but not on verification: {exc.__class__.__name__}")
    # The floor, asserted two ways. First the positive half: what the good connection
    # actually negotiated, which a server that accepted anything older would fail.
    negotiated = negotiated_version(port, ca)
    record("the negotiated protocol is TLS 1.2 or 1.3, read from the live connection",
           negotiated in ("TLSv1.2", "TLSv1.3"), str(negotiated))
    # Then the negative half, with both bounds pinned so a real TLS 1.1 ClientHello is sent,
    # and with a connection failure NOT accepted as a refusal: `OSError` would have passed
    # against a dead port.
    try:
        get(port, "/healthz", context=tls_context(ca, only_version=ssl.TLSVersion.TLSv1_1))
        record("TLS 1.1 is refused BY THE SERVER: the floor is 1.2", False, "it connected")
    except ssl.SSLError as exc:
        local = "no protocols available" in str(exc).lower()
        record("TLS 1.1 is refused BY THE SERVER: the floor is 1.2", not local,
               f"{exc.__class__.__name__}: {exc}"[:110])
    except OSError as exc:
        record("TLS 1.1 is refused BY THE SERVER: the floor is 1.2", False,
               f"the connection failed without a TLS alert, so nothing was tested: "
               f"{exc.__class__.__name__}")

    # --- 5. The API itself, over TLS, with a real session.
    status, _, body = get(port, "/api/v1/meta", context=tls_context(ca), token=analyst)
    record("an authenticated API request succeeds over TLS", status == 200, f"status={status}")
    status, _, body = get(port, "/api/v1/observations/latest", context=tls_context(ca), token=analyst)
    record("the observation path answers over TLS", status in (200, 404, 503), f"status={status}")
    # The check that would have caught the buffering defect. /healthz and /latest pass either
    # way; a buffered stream shows up only as events that never arrive.
    events = stream_over_tls(port, ca, analyst)
    record("two STREAM events arrive over TLS, so the stream is not sitting in a proxy buffer",
           len(events) >= 2 and events[0] == "snapshot", ", ".join(events) or "none in 20 s")

    # --- 6. Criterion 1: the plaintext path is UNCHANGED.
    status, plain_headers, body = get(plain, "/healthz")
    record("the plaintext listener still answers: the D-24 default is unchanged",
           status == 200 and body.strip() == b"ok", f"status={status}")
    record("and it carries NO HSTS, which would be meaningless over plaintext",
           not any(name.lower() == "strict-transport-security" for name, _ in plain_headers))
    status, _, _ = get(plain, "/api/v1/meta", token=analyst)
    record("the plaintext API still answers", status == 200, f"status={status}")

    # --- 7. The scheme the BACKEND sees. Found by this milestone's security review:
    #        the inner hop used to overwrite X-Forwarded-Proto with its own `http`,
    #        so a session cookie minted over TLS carried no `Secure` and the still
    #        published plaintext listener would have received it in clear text.
    #        /api/v1/meta echoes nothing, so this is asserted where it is decided:
    #        a cleared session cookie is built from isSecureRequest(req).
    # The first version of this check asked for a Set-Cookie on a GET to a POST-only route,
    # got a 405 with no cookie, and passed on the status code alone — so reverting the fix
    # would have left it green. The scheme is asserted where it is decided instead: in the
    # rendered configuration inside the running container, read live, so a template that
    # stopped forwarding the client's scheme fails here.
    rendered = exec_in_web(state, ["cat", "/etc/nginx/conf.d/default.conf"])
    record("the inner hop forwards the CLIENT's scheme, not its own: the rendered "
           "configuration uses the trusted-proto map on every proxied location",
           rendered.count("proxy_set_header X-Forwarded-Proto $cbdc_forwarded_proto;") == 5
           and "proxy_set_header X-Forwarded-Proto $scheme;" not in rendered,
           f"{rendered.count('$cbdc_forwarded_proto')} uses, "
           f"{rendered.count('X-Forwarded-Proto $scheme')} left asserting its own scheme")
    record("and the map trusts the header only from the container's own loopback, so a client "
           "on the published port cannot assert https for itself",
           "map $remote_addr $cbdc_trusted_proto" in rendered and "127.0.0.1" in rendered)

    # --- 8. Nothing was published beyond loopback.
    # The published binding is the authority, read from Docker rather than inferred: a probe
    # that fails to connect proves nothing on its own, and on a host whose name resolves to
    # 127.0.0.1 it would have reported a spurious failure.
    published = exec_compose_port(state, 443)
    record("the TLS port is published on loopback ONLY, as Docker reports the binding (D-16)",
           published.startswith("127.0.0.1:"), published or "no binding reported")
    routable = [a for a in host_addresses() if not a.startswith("127.")]
    if routable:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            probe.settimeout(2.0)
            reachable = probe.connect_ex((routable[0], port)) == 0
        record("and it is not reachable on this host's routable address either",
               not reachable, routable[0])
    else:
        record("this host has no routable IPv4 address, so the socket probe is not run: the "
               "published binding above is the evidence", True)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--project", help="an existing stack from p3_stack.py up --tls")
    parser.add_argument("--up", action="store_true", help="start a disposable TLS stack, run, and remove it")
    parser.add_argument("--root", type=Path, default=p3.default_root())
    parser.add_argument("--keep", action="store_true", help="leave the stack up afterwards")
    args = parser.parse_args(argv)
    if bool(args.project) == bool(args.up):
        print("choose exactly one of --project and --up", file=sys.stderr)
        return 2

    state = p3.load_state(args.root, args.project) if args.project else p3.up(args.root, tls=True)
    try:
        run_checks(state)
    finally:
        if args.up and not args.keep:
            p3.cleanup(state, args.root)

    failed = [name for name, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} TLS checks as specified", flush=True)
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
