#!/usr/bin/env python3
"""Self-check for the two socket defects fixed after the 3.3-L review.

Runs on **host loopback only**: no Docker, no provider, no egress, no network
beyond 127.0.0.1 and a socket pair. Exits non-zero on any failed expectation,
like `infra/testing/a4_demo/run_demo.py`.

    python infra/ecb_fetch/socket_check.py

What it pins:

1. `egress_proxy.pump` copies a payload larger than any socket send buffer
   without losing a byte. The sockets carry a timeout and are not in
   non-blocking mode: `sendall` on a truly non-blocking socket raises
   `BlockingIOError` once the send buffer fills, possibly after a partial
   write, so the tunnel used to lose bytes mid-stream on a slow peer.
2. `EcbHttpsTransport._tunnel` reads the proxy's reply to its end. A status
   line split across two segments used to read as a refusal, and a refusal
   there is classified PERMANENT — a transient read would retire the source.
"""
from __future__ import annotations

import socket
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from ecb_https_transport import ClientFailure, EcbHttpsTransport  # noqa: E402
from egress_proxy import Proxy, parse_connect  # noqa: E402

PAYLOAD = b"x" * (4 << 20)  # 4 MiB: larger than any default send buffer
FAILURES = []


def check(name: str, ok: bool) -> None:
    print(f"{'PASS' if ok else 'FAIL'} {name}")
    if not ok:
        FAILURES.append(name)


def check_pump_moves_a_large_payload() -> None:
    """One direction, 4 MiB, through `pump`, counted at the far end."""
    left, right = socket.socketpair()
    far_in, far_out = socket.socketpair()
    received = bytearray()

    def drain() -> None:
        # A SLOW peer, which is the condition under test: it does not read for a
        # moment, so the pump's send buffer fills while it is writing. With the
        # sockets in non-blocking mode that is exactly when `sendall` raises
        # BlockingIOError, having possibly already written part of the chunk,
        # and the tunnel dies with bytes lost. A fast drain never reaches it.
        time.sleep(1.5)
        while True:
            chunk = far_out.recv(65536)
            if not chunk:
                return
            received.extend(chunk)

    reader = threading.Thread(target=drain, daemon=True)
    reader.start()
    pumper = threading.Thread(target=Proxy.pump, args=(right, far_in), daemon=True)
    pumper.start()

    left.sendall(PAYLOAD)
    left.shutdown(socket.SHUT_WR)
    pumper.join(timeout=30)
    try:
        far_in.shutdown(socket.SHUT_WR)
    except OSError:
        pass
    reader.join(timeout=30)
    for sock in (left, right, far_in, far_out):
        try:
            sock.close()
        except OSError:
            pass

    check(f"pump copied all {len(PAYLOAD)} bytes (got {len(received)})",
          bytes(received) == PAYLOAD)


def serve_once(reply_parts) -> int:
    """A one-shot loopback listener that answers a CONNECT with `reply_parts`."""
    listener = socket.socket()
    listener.bind(("127.0.0.1", 0))
    listener.listen(1)
    port = listener.getsockname()[1]

    def run() -> None:
        conn, _ = listener.accept()
        with conn:
            conn.recv(4096)
            for part in reply_parts:
                conn.sendall(part)
                # Force a separate segment, which is the condition under test.
                conn.settimeout(0.2)
                try:
                    conn.recv(1)
                except OSError:
                    pass
        listener.close()

    threading.Thread(target=run, daemon=True).start()
    return port


def check_split_connect_reply_is_accepted() -> None:
    """The 200 arrives in two segments; the tunnel must still open."""
    port = serve_once([b"HTTP/1.1 200 Conn", b"ection established\r\n\r\n"])
    transport = EcbHttpsTransport("data-api.ecb.europa.eu",
                                  allowlist=["data-api.ecb.europa.eu"],
                                  proxy=f"127.0.0.1:{port}")
    try:
        sock = transport._tunnel()
        sock.close()
        check("a CONNECT reply split across two segments opens the tunnel", True)
    except ClientFailure as failure:
        check(f"a CONNECT reply split across two segments opens the tunnel "
              f"(got {failure.reason})", False)


def check_a_refusal_is_still_a_refusal() -> None:
    """The fix must not turn a real 403 into an accepted tunnel."""
    port = serve_once([b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n"])
    transport = EcbHttpsTransport("data-api.ecb.europa.eu",
                                  allowlist=["data-api.ecb.europa.eu"],
                                  proxy=f"127.0.0.1:{port}")
    try:
        transport._tunnel().close()
        check("a 403 from the proxy is still refused", False)
    except ClientFailure as failure:
        check(f"a 403 from the proxy is still refused ({failure.reason})",
              failure.reason == "egress_host_not_allowed")


def check_the_proxy_policy_is_unchanged() -> None:
    """The allowlist and CONNECT-only rules are untouched by the socket fix."""
    check("GET is refused", parse_connect(b"GET / HTTP/1.1\r\n")[0] is None)
    target, reason = parse_connect(b"CONNECT data-api.ecb.europa.eu:443 HTTP/1.1\r\n")
    check("CONNECT to the host on 443 parses",
          target == ("data-api.ecb.europa.eu", 443) and reason is None)
    policy = Proxy(["data-api.ecb.europa.eu"], 0)
    check("the allowlist is one lower-cased host",
          policy.allowlist == ("data-api.ecb.europa.eu",))


def main() -> int:
    check_the_proxy_policy_is_unchanged()
    check_pump_moves_a_large_payload()
    check_split_connect_reply_is_accepted()
    check_a_refusal_is_still_a_refusal()
    print(f"\nRESULT: {'OK' if not FAILURES else 'FAILED'} ({len(FAILURES)} failing)")
    return 1 if FAILURES else 0


if __name__ == "__main__":
    raise SystemExit(main())
