#!/usr/bin/env python3
"""**G-TS1: the single authorized GOV.UK HEAD request.** Headers, recorded.

Phase 3.6-L-partial. Granted 6 December 2026 as the follow-up to **Z-6**, whose
fetch resolved the response schema and found **no publication timestamp in the
body**. The HTTP response headers were not captured by that run, so this one
request reads them — and nothing else.

    docker compose -f infra/compose.govuk-egress.yaml \
                   -f infra/compose.govuk-fetch.yaml run --rm govuk-head

Terms, the same as Z-6's: **one** request, the current UTC day only, that exact
URL, inside `govuk_private` through the CONNECT-only proxy, TLS verified, **no
redirect followed, no retry, no credential**, a bounded read, the record written
**outside the repository**, and **nothing interpreted**: there is no adapter, no
store, no quarantine, no observation path, no display and no knowledge write.

A **HEAD** deliberately, not a GET: the body is already recorded under Z-6 with
its SHA-256, and HEAD takes no second copy of it. The header block is read
bounded to 8 KiB and recorded verbatim; **whether `Last-Modified` is a
defensible publication timestamp is a judgement made in the documents, never
here.**
"""
from __future__ import annotations

import hashlib
import json
import os
import ssl
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, "/work/ecb_fetch")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ecb_fetch"))

import ecb_https_transport as T  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
from permission import permission_or_refuse  # noqa: E402

HOST = "www.gov.uk"
PATH = "/bank-holidays.json"
MAX_HEADER_BYTES = 8192
T.CONNECT_TIMEOUT_S = 30.0
T.READ_TIMEOUT_S = 30.0

EVIDENCE_DIR = Path(os.environ["GOVUK_EVIDENCE_DIR_IN_CONTAINER"]) \
    if "GOVUK_EVIDENCE_DIR_IN_CONTAINER" in os.environ else Path("/work/evidence")


def head(proxy: str | None) -> tuple[dict, str]:
    """One HEAD. Returns the parsed headers and the verbatim header block."""
    transport = T.EcbHttpsTransport(HOST, allowlist=[HOST], proxy=proxy)
    raw = transport._tunnel()
    try:
        context = T._tls_context()
        try:
            tls = context.wrap_socket(raw, server_hostname=HOST)
        except ssl.SSLCertVerificationError:
            raise T.ClientFailure("certificate_verification_failed", transient=False) from None
        except ssl.SSLError:
            raise T.ClientFailure("tls_handshake_failed") from None
        with tls:
            tls.settimeout(T.READ_TIMEOUT_S)
            request = (f"HEAD {PATH} HTTP/1.1\r\n"
                       f"Host: {HOST}\r\n"
                       "Accept: application/json\r\n"
                       "User-Agent: cbdc-research-client/0.1\r\n"
                       "Connection: close\r\n\r\n")
            tls.sendall(request.encode("ascii"))
            buffer = b""
            while b"\r\n\r\n" not in buffer:
                try:
                    chunk = tls.recv(4096)
                except (ssl.SSLError, OSError):
                    raise T.ClientFailure("connection_reset_mid_response") from None
                if not chunk:
                    raise T.ClientFailure("connection_reset_mid_response") from None
                buffer += chunk
                if len(buffer) > MAX_HEADER_BYTES:
                    raise T.ClientFailure("header_too_large", transient=False) from None
            block = buffer.partition(b"\r\n\r\n")[0].decode("latin-1")
            lines = block.split("\r\n")
            headers = {}
            for line in lines[1:]:
                name, _, value = line.partition(":")
                if name.strip():
                    headers[name.strip().lower()] = value.strip()
            headers["_status_line"] = lines[0]
            return headers, block
    finally:
        try:
            raw.close()
        except OSError:
            pass


def main() -> int:
    # A spent permission is refused before any socket exists (see permission.py).
    named_permission = permission_or_refuse()
    proxy = os.environ.get("ECB_EGRESS_PROXY") or None
    allowed = [h.strip() for h in (os.environ.get("ECB_EGRESS_ALLOW") or "").split(",") if h.strip()]
    checks = [("the run goes through the CONNECT proxy", proxy is not None),
              ("the allowlist is exactly this one host", allowed == [HOST])]
    for name, ok in checks:
        print(f"{'PASS' if ok else 'FAIL'} {name}")
    if not all(ok for _n, ok in checks):
        return 2

    now = datetime.now(timezone.utc)
    fault = None
    headers, block = None, None
    try:
        headers, block = head(proxy)
    except T.ClientFailure as failure:
        fault = failure.reason

    record = {
        "milestone": "3.6-L-partial",
        "permission": named_permission,
        "grant": "G-TS1, owner grant of 6 December 2026: one HEAD, one day, one URL",
        "source_id": "govuk.bank_holidays",
        "method": "HEAD",
        "run_at": now.isoformat(),
        "host": HOST,
        "path": PATH,
        "via_proxy": proxy is not None,
        "transport_calls": 1,
        "requests_today": 1,
        "header_ceiling_bytes": MAX_HEADER_BYTES,
        "timeout_s": T.READ_TIMEOUT_S,
        "redirect_followed": False,
        "credential": "none: keyless (Gate 3 V-6)",
        "fault": fault,
        # No `source_timestamp` and no `source_timestamp_basis`: whether any
        # header is a publication instant is a decision, not this script's.
        "response_headers": headers,
        "response_header_block": block,
    }
    if block is not None:
        record["response_header_block_sha256"] = hashlib.sha256(
            block.encode("latin-1")).hexdigest()

    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
    path = EVIDENCE_DIR / f"govuk_single_head_{now.strftime('%Y%m%dT%H%M%SZ')}.json"
    path.write_text(json.dumps(record, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps(record, indent=2, sort_keys=True))
    print(f"INFO evidence written to {path}")
    if fault is not None:
        print(f"FAIL transport: {fault}")
        return 1
    print("RESULT: OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
