#!/usr/bin/env python3
"""The real HTTPS transport for `ecb.fx.reference`, and the only networked code
in Phase 3.3-L.

**It lives outside every build context on purpose.** `cbdc_ingestion` imports no
socket, TLS or HTTP client module, and `services/ingestion/tests/test_boundary.py`
asserts that over every module in the package. 3.3-L does not relax that: the
adapter takes a transport, and this is the one injected for the single
authorized fetch (**G-9**).

**What it enforces, each item a decision rather than a default:**

| # | Rule |
|---|---|
| **Allowlist** | The host must be in the allowlist passed in, which comes from the registry record. Checked **before** a socket exists, and again by the proxy, which is on a different network (A-7) |
| **Redirects** | **Never followed.** `http.client` does not follow them, and nothing here reads `Location`: a 3xx is returned to the adapter as a status, which `classify_status` refuses as `redirect_not_allowed` (owner decision R-5) |
| **TLS** | `ssl.create_default_context()` with `check_hostname` and `CERT_REQUIRED` asserted **in code**. There is no flag, environment variable or argument that disables verification (T-7) |
| **Body** | Read in bounded chunks and abandoned at the cap, so an oversized body is refused **while reading** (AD-5 §7.3) |
| **Timeouts** | Finite connect and read timeouts, so a hung provider ends the attempt |
| **Credentials** | None. The interface is keyless, so no header, no query parameter and no file is read (Gate 3 V-7) |

The failure shape is `ClientFailure(reason)`, which is what the in-process
injector raises too, so S5's exercise is evidence about the adapter's handling.
"""
from __future__ import annotations

import socket
import ssl
from dataclasses import dataclass
from typing import Optional, Sequence
from urllib.parse import quote

KIND = "https_egress_allowlisted"
MAX_BODY_BYTES = 1 << 20
CONNECT_TIMEOUT_S = 10.0
READ_TIMEOUT_S = 20.0


class ClientFailure(Exception):
    """A transport failure, in the shape the adapter classifies."""

    def __init__(self, reason: str, *, transient: bool = True) -> None:
        super().__init__(reason)
        self.reason = reason
        self.transient = bool(transient)


@dataclass
class Response:
    status: int
    content_type: str
    body: bytes
    truncated: bool = False


def _tls_context() -> ssl.SSLContext:
    """A verifying context, asserted rather than assumed."""
    context = ssl.create_default_context()
    # Not configurable, and checked here so a future edit that weakened it fails
    # immediately rather than silently accepting any certificate.
    if not context.check_hostname or context.verify_mode is not ssl.CERT_REQUIRED:
        raise ClientFailure("tls_verification_not_enforced", transient=False)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    return context


class EcbHttpsTransport:
    """One host, one port, optionally through the A-7 egress proxy."""

    kind = KIND

    def __init__(self, host: str, *, allowlist: Sequence[str],
                 proxy: Optional[str] = None, series_key: str = "",
                 port: int = 443) -> None:
        self.host = str(host).strip().lower()
        # 443 for the provider, and the only reason this is a parameter is
        # Phase 3.7-L S2: the live-transport fault set drives this same class
        # against LOCAL endpoints on ephemeral ports, so the faults are
        # exercised on a real socket and a real TLS handshake rather than
        # simulated in-process. It changes no default and no provider path.
        self.port = int(port)
        self.allowlist = tuple(h.strip().lower() for h in allowlist)
        if self.host not in self.allowlist:
            raise ClientFailure("egress_host_not_allowed", transient=False)
        self.proxy = proxy  # "host:port" of the CONNECT proxy, or None
        self.series_key = series_key
        self.requests: list = []
        # The last response, so the G-9 runner can record the body's size and
        # hash as evidence. It is the response, never a credential.
        self.last_response: Optional[Response] = None

    # ------------------------------------------------------------------ sockets
    def _tunnel(self) -> socket.socket:
        """A TCP socket to the host, through the proxy when one is configured."""
        if self.proxy is None:
            try:
                return socket.create_connection((self.host, self.port), timeout=CONNECT_TIMEOUT_S)
            except socket.gaierror:
                raise ClientFailure("dns_resolution_failed") from None
            except OSError as exc:
                raise ClientFailure(f"connect_failed:{exc.__class__.__name__}") from None
        proxy_host, _, proxy_port = self.proxy.rpartition(":")
        try:
            sock = socket.create_connection((proxy_host, int(proxy_port)),
                                            timeout=CONNECT_TIMEOUT_S)
        except socket.gaierror:
            raise ClientFailure("proxy_dns_resolution_failed") from None
        except OSError as exc:
            raise ClientFailure(f"proxy_unreachable:{exc.__class__.__name__}") from None
        sock.settimeout(CONNECT_TIMEOUT_S)
        request = (f"CONNECT {self.host}:{self.port} HTTP/1.1\r\n"
                   f"Host: {self.host}:{self.port}\r\n\r\n")
        # Read to the end of the proxy's reply, not one `recv`. A status line
        # split across two segments would otherwise read as a refusal, and a
        # refusal here is classified PERMANENT — a transient read would retire
        # the source.
        answer = b""
        try:
            sock.sendall(request.encode("ascii"))
            while b"\r\n\r\n" not in answer:
                chunk = sock.recv(4096)
                if not chunk:
                    break
                answer += chunk
                if len(answer) > 8192:
                    sock.close()
                    raise ClientFailure("proxy_reply_too_large", transient=False) from None
        except ClientFailure:
            raise
        except OSError as exc:
            sock.close()
            raise ClientFailure(f"proxy_handshake_failed:{exc.__class__.__name__}") from None
        first = answer.split(b"\r\n", 1)[0] if answer else b""
        if b" 200 " not in first:
            sock.close()
            # The proxy refused: the host is not on ITS allowlist. Reported as
            # the egress refusal it is, not as a generic network error.
            raise ClientFailure("egress_host_not_allowed", transient=False)
        return sock

    # ------------------------------------------------------------------- fetch
    def fetch(self, *, path: str, publication: str) -> Response:
        """One request for one publication. Returns a response or raises.

        The query is built here, from the publication the adapter asked for; the
        registry's `endpoint` carries no query, as AD-4 §2 requires.
        """
        if not path.startswith("/"):
            raise ClientFailure("bad_path", transient=False)
        day = quote(str(publication), safe="-")
        target = (f"{path}?startPeriod={day}&endPeriod={day}"
                  "&format=csvdata&detail=dataonly")
        self.requests.append({"host": self.host, "path": path, "publication": publication,
                              "via_proxy": self.proxy is not None})
        raw = self._tunnel()
        try:
            context = _tls_context()
            try:
                tls = context.wrap_socket(raw, server_hostname=self.host)
            except ssl.SSLCertVerificationError:
                raise ClientFailure("certificate_verification_failed", transient=False) from None
            except ssl.SSLError:
                raise ClientFailure("tls_handshake_failed") from None
            except OSError as exc:
                raise ClientFailure(f"tls_handshake_failed:{exc.__class__.__name__}") from None
            with tls:
                tls.settimeout(READ_TIMEOUT_S)
                request = (
                    f"GET {target} HTTP/1.1\r\n"
                    f"Host: {self.host}\r\n"
                    "Accept: text/csv\r\n"
                    # A generic client name and a contact-free identity: no user,
                    # project or email is disclosed to the provider.
                    "User-Agent: cbdc-research-client/0.1\r\n"
                    "Connection: close\r\n\r\n"
                )
                try:
                    tls.sendall(request.encode("ascii"))
                except OSError:
                    raise ClientFailure("connection_reset_mid_response") from None
                response = self._read(tls)
                self.last_response = response
                return response
        finally:
            try:
                raw.close()
            except OSError:
                pass

    def _read(self, tls) -> Response:
        """Reads the response, bounded, and refuses a truncated one."""
        buffer = b""
        truncated = False
        while b"\r\n\r\n" not in buffer:
            try:
                chunk = tls.recv(65536)
            except (ssl.SSLError, OSError):
                raise ClientFailure("connection_reset_mid_response") from None
            if not chunk:
                raise ClientFailure("connection_reset_mid_response") from None
            buffer += chunk
            if len(buffer) > MAX_BODY_BYTES:
                raise ClientFailure("header_too_large", transient=False) from None
        head, _, rest = buffer.partition(b"\r\n\r\n")
        lines = head.decode("latin-1").split("\r\n")
        try:
            status = int(lines[0].split(" ")[1])
        except (IndexError, ValueError):
            raise ClientFailure("unparsable_status_line", transient=False) from None
        headers = {}
        for line in lines[1:]:
            name, _, value = line.partition(":")
            key = name.strip().lower()
            # Two different Content-Lengths are a framing contradiction, and last-wins would
            # pick one of them silently. Refused.
            if key == "content-length" and key in headers and headers[key] != value.strip():
                raise ClientFailure("duplicate_content_length", transient=False) from None
            headers[key] = value.strip()
        body = rest
        while len(body) < MAX_BODY_BYTES:
            try:
                chunk = tls.recv(65536)
            except (ssl.SSLError, OSError):
                # A reset part-way through the body is a whole-response
                # rejection, never a partial value (AD-5 §7.3).
                raise ClientFailure("connection_reset_mid_response") from None
            if not chunk:
                break
            body += chunk
        # Phase 3.7-L S2 found this: a connection that ended part-way through the
        # body was returned as a complete 200 with a short body, because only an
        # ERROR on recv was treated as a reset and an orderly close was not. The
        # live reset case classified as `no_data_row`, and a truncated prefix
        # that happened to parse as one full CSV row would have been accepted as
        # a value — the partial response AD-5 §7.3 forbids. A promised length
        # that did not arrive is the same whole-response rejection as a reset.
        if len(body) >= MAX_BODY_BYTES:
            truncated = True
        declared = headers.get("content-length")
        # Checked AFTER truncation, and not when the read stopped at the cap: an
        # oversized body is already a whole-response rejection with its own
        # reason (`truncated`), and reporting it as a reset instead would change
        # a permanent refusal into a retried one. Not with a transfer encoding
        # either: there the length is the encoding's, and the dechunker below is
        # what decides the body is complete.
        if declared is not None and not truncated and headers.get("transfer-encoding", "") == "":
            try:
                expected = int(declared)
            except ValueError:
                raise ClientFailure("unparsable_content_length", transient=False) from None
            if expected < 0:
                raise ClientFailure("unparsable_content_length", transient=False) from None
            if len(body) < expected:
                raise ClientFailure("connection_reset_mid_response") from None
            # Longer than declared is not a short read but a SURPLUS, and on a CSV path a
            # surplus is an extra row. Refused rather than truncated to the declared length:
            # a response that disagrees with its own framing is not one to guess about.
            if len(body) > expected:
                raise ClientFailure("content_length_mismatch", transient=False) from None
        # Chunked transfer: the adapter's parser needs the entity, so unwrap the
        # one encoding that is not the entity itself. Anything else is refused
        # rather than guessed at.
        encoding = headers.get("transfer-encoding", "").lower()
        if encoding == "chunked":
            body = _dechunk(body)
        elif encoding:
            raise ClientFailure(f"unsupported_transfer_encoding:{encoding}", transient=False)
        return Response(status=status, content_type=headers.get("content-type", ""),
                        body=body, truncated=truncated)


def _dechunk(body: bytes) -> bytes:
    """Decodes chunked transfer encoding, or refuses the whole response."""
    out = b""
    rest = body
    while True:
        line, sep, rest = rest.partition(b"\r\n")
        if not sep:
            raise ClientFailure("malformed_chunked_body", transient=False)
        try:
            size = int(line.split(b";")[0], 16)
        except ValueError:
            raise ClientFailure("malformed_chunked_body", transient=False) from None
        if size == 0:
            return out
        if len(rest) < size:
            raise ClientFailure("connection_reset_mid_response")
        out += rest[:size]
        rest = rest[size:]
        if rest[:2] == b"\r\n":
            rest = rest[2:]
