#!/usr/bin/env python3
"""A-7's egress enforcement **outside the adapter's process**: a CONNECT-only,
allowlisting forward proxy.

Phase 3.3-L, owner decision 1 of 5 December 2026: minimal private-Compose
network-level egress enforcement, scoped to the ECB adapter. AD-5 §14 gap 2
recorded egress enforcement as unspecified; AD-10 §3.5 and §12.2 now specify it
for this one adapter, and this file is the implementation.

**Two independent controls, and neither is the adapter's goodwill:**

1. **No route.** The fetcher runs on a Compose network declared `internal: true`,
   which has **no gateway**: a direct outbound connection has nowhere to go, and
   a name outside the Compose network does not resolve. That is the control that
   survives a bug, a dependency or a deliberate change in the adapter.
2. **One destination.** The only reachable path out is this proxy, which accepts
   **`CONNECT` and nothing else**, to a host on its allowlist, on port 443 and
   nothing else. Every other request is refused with 403 and logged.

**Why a CONNECT tunnel and not a terminating proxy.** The client must verify the
provider's certificate itself (T-7: outbound TLS verification is mandatory and
is never disabled). A proxy that terminated TLS would be a man in the middle
holding a certificate the client would have to be told to trust, which is
exactly the control being preserved. This proxy therefore copies bytes and
cannot read them.

Stdlib only: no dependency to vet, and the whole policy is the 30 lines below.
"""
from __future__ import annotations

import argparse
import logging
import selectors
import socket
import sys
import threading

LOG = logging.getLogger("ecb-egress-proxy")

# The one port a TLS tunnel may reach. 80 is deliberately absent: a cleartext
# fetch of a published figure would be unauthenticated data.
ALLOWED_PORT = 443
MAX_REQUEST_BYTES = 8192
IDLE_TIMEOUT_S = 30.0


def parse_connect(request: bytes) -> tuple:
    """`(host, port)` from a CONNECT request line, or a refusal reason.

    Anything that is not exactly `CONNECT host:port HTTP/1.x` is refused: a
    proxy that accepted GET would let the fetcher reach a plain URL, and a proxy
    that guessed a port would let it reach any service on the allowed host.
    """
    head = request.split(b"\r\n", 1)[0]
    try:
        method, target, version = head.decode("ascii").split(" ")
    except (UnicodeDecodeError, ValueError):
        return None, "unparsable_request_line"
    if method != "CONNECT":
        return None, f"method_not_allowed:{method}"
    if not version.startswith("HTTP/1."):
        return None, "unsupported_http_version"
    host, _, port = target.rpartition(":")
    if not host or not port.isdigit():
        return None, "unparsable_authority"
    return (host, int(port)), None


class Proxy:
    def __init__(self, allowlist, port: int, bind: str = "0.0.0.0") -> None:
        # A tuple, lower-cased once: the policy is fixed at start and cannot be
        # changed by a request.
        self.allowlist = tuple(host.strip().lower() for host in allowlist if host.strip())
        if not self.allowlist:
            raise SystemExit("an empty allowlist would allow nothing; pass --allow HOST")
        self.port = int(port)
        self.bind = str(bind)
        self.refusals = 0
        self.tunnels = 0

    def refuse(self, client: socket.socket, reason: str) -> None:
        self.refusals += 1
        LOG.warning("refused: %s", reason)
        try:
            client.sendall(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n"
                           b"Connection: close\r\n\r\n")
        except OSError:
            pass
        client.close()

    def handle(self, client: socket.socket) -> None:
        client.settimeout(IDLE_TIMEOUT_S)
        try:
            request = client.recv(MAX_REQUEST_BYTES)
        except OSError:
            client.close()
            return
        if not request:
            client.close()
            return
        target, reason = parse_connect(request)
        if target is None:
            self.refuse(client, reason)
            return
        host, port = target
        if host.lower() not in self.allowlist:
            self.refuse(client, f"host_not_allowed:{host}")
            return
        if port != ALLOWED_PORT:
            self.refuse(client, f"port_not_allowed:{port}")
            return
        try:
            upstream = socket.create_connection((host, port), timeout=IDLE_TIMEOUT_S)
        except OSError as exc:
            self.refuse(client, f"upstream_unreachable:{exc.__class__.__name__}")
            return
        self.tunnels += 1
        LOG.info("tunnel opened to %s:%s", host, port)
        try:
            client.sendall(b"HTTP/1.1 200 Connection established\r\n\r\n")
            self.pump(client, upstream)
        finally:
            for sock in (client, upstream):
                try:
                    sock.close()
                except OSError:
                    pass

    @staticmethod
    def pump(a: socket.socket, b: socket.socket) -> None:
        """Copies bytes both ways until either side closes. Reads nothing.

        The sockets carry a **timeout**, they are not put in non-blocking mode:
        `sendall` on a truly non-blocking socket raises `BlockingIOError` as
        soon as the send buffer fills, and it may already have written part of
        the chunk, so the tunnel would silently lose bytes mid-stream on any
        slow peer. With a timeout, `sendall` loops internally and only a genuine
        stall ends the tunnel.
        """
        with selectors.DefaultSelector() as selector:
            for sock in (a, b):
                sock.settimeout(IDLE_TIMEOUT_S)
                selector.register(sock, selectors.EVENT_READ)
            while True:
                events = selector.select(timeout=IDLE_TIMEOUT_S)
                if not events:
                    return
                for key, _mask in events:
                    source = key.fileobj
                    sink = b if source is a else a
                    try:
                        chunk = source.recv(65536)
                    except (BlockingIOError, InterruptedError):
                        continue
                    except OSError:
                        return
                    if not chunk:
                        return
                    try:
                        sink.sendall(chunk)
                    except OSError:
                        return

    def serve(self) -> None:
        listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        # Defaults to every interface, which is right INSIDE the gateway-less `ecb_private`
        # network where there is no other interface to reach. Phase 3.7-L's harness runs this
        # same proxy as a HOST process, where that default would publish a CONNECT proxy on the
        # LAN, so it passes --bind 127.0.0.1. The container's behaviour is unchanged.
        listener.bind((self.bind, self.port))
        listener.listen(8)
        LOG.info("allowlist=%s port=%s", ",".join(self.allowlist), self.port)
        print(f"PROXY READY allowlist={','.join(self.allowlist)} port={self.port}", flush=True)
        while True:
            client, _address = listener.accept()
            threading.Thread(target=self.handle, args=(client,), daemon=True).start()


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--allow", action="append", default=[],
                        help="a host that CONNECT may reach; repeatable")
    parser.add_argument("--port", type=int, default=8888)
    parser.add_argument("--bind", default="0.0.0.0",
                        help="the address to listen on; 0.0.0.0 inside the gateway-less Compose "
                             "network, 127.0.0.1 when this runs as a host process (3.7-L S2)")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s",
                        stream=sys.stdout)
    Proxy(args.allow, args.port, args.bind).serve()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
