#!/usr/bin/env python3
"""**Z-6: the single authorized GOV.UK fetch.** One request, recorded, not interpreted.

Phase 3.6-L-partial, under the terms of
`docs/PHASE3_36L_FIRST_FETCH_PROCEDURE.md` v1.1 (T-1 to T-4, X-1 to X-9) and the
owner's Z-6 grant of 6 December 2026. Run **once**, by hand, inside the confined
network:

    docker compose -f infra/compose.govuk-egress.yaml run --rm govuk-fetch

There is **no adapter** (S4 is deferred under F-2(c) until this response's schema
is verified), so this script validates, normalizes and classifies **nothing**.
It performs one bounded GET, writes the body verbatim with its SHA-256, and
exits. It constructs no envelope, touches no database, writes no knowledge and
displays nothing.

The TLS context, the CONNECT tunnel and the bounded whole-response read are the
**shipped** `EcbHttpsTransport`'s, unmodified: a second copy of a security
control is a second thing to keep correct (decision A-3). Only the request line
differs — this URL carries no query and asks for JSON — so `fetch` is overridden
and nothing else is.

Per X-9 of the grant as amended by the owner on 6 December 2026, the evidence
file is written to a host directory **outside the repository**; only its
metadata and the body's SHA-256 are committed.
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
# T-4: 30 seconds, connect and read. Set on the shipped module for this process
# only; nothing is written back and no default on any other path changes.
T.CONNECT_TIMEOUT_S = 30.0
T.READ_TIMEOUT_S = 30.0
# T-2: 1 MiB hard, which is the shipped ceiling already. Asserted, not set.
assert T.MAX_BODY_BYTES == 1 << 20, "T-2 requires a 1 MiB ceiling"

EVIDENCE_DIR = Path(os.environ.get("GOVUK_EVIDENCE_DIR", "/work/evidence"))


class GovUkTransport(T.EcbHttpsTransport):
    """One bounded GET of one fixed URL. No query, no retry, no redirect."""

    def fetch(self, *, path: str = PATH, publication: str = "") -> T.Response:
        if path != PATH:
            raise T.ClientFailure("bad_path", transient=False)
        self.requests.append({"host": self.host, "path": path,
                              "via_proxy": self.proxy is not None})
        raw = self._tunnel()
        try:
            context = T._tls_context()
            try:
                tls = context.wrap_socket(raw, server_hostname=self.host)
            except ssl.SSLCertVerificationError:
                raise T.ClientFailure("certificate_verification_failed", transient=False) from None
            except ssl.SSLError:
                raise T.ClientFailure("tls_handshake_failed") from None
            with tls:
                tls.settimeout(T.READ_TIMEOUT_S)
                request = (
                    f"GET {path} HTTP/1.1\r\n"
                    f"Host: {self.host}\r\n"
                    "Accept: application/json\r\n"
                    # A generic client name and no contact detail: no user,
                    # project or email is disclosed to the provider.
                    "User-Agent: cbdc-research-client/0.1\r\n"
                    "Connection: close\r\n\r\n"
                )
                try:
                    tls.sendall(request.encode("ascii"))
                except OSError:
                    raise T.ClientFailure("connection_reset_mid_response") from None
                response = self._read(tls)
                self.last_response = response
                return response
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
    checks = [
        ("X-1 the run goes through the CONNECT proxy", proxy is not None),
        ("X-2 the allowlist is exactly this one host", allowed == [HOST]),
        ("X-5 no credential is configured", not any(
            k for k in os.environ if "TOKEN" in k or "SECRET" in k or "PASSWORD" in k)),
    ]
    for name, ok in checks:
        print(f"{'PASS' if ok else 'FAIL'} {name}")
    if not all(ok for _n, ok in checks):
        return 2

    transport = GovUkTransport(HOST, allowlist=[HOST], proxy=proxy)
    now = datetime.now(timezone.utc)
    fault = None
    response = None
    try:
        response = transport.fetch()
    except T.ClientFailure as failure:
        fault = failure.reason

    evidence = {
        "milestone": "3.6-L-partial",
        "permission": named_permission,
        "grant": "Z-6, owner grant of 6 December 2026, under T-1 to T-4 and X-1 to X-9",
        "source_id": "govuk.bank_holidays",
        "run_at": now.isoformat(),
        "host": HOST,
        "path": PATH,
        "via_proxy": proxy is not None,
        "requests": transport.requests,
        "transport_calls": len(transport.requests),
        "requests_today": len(transport.requests),
        "byte_ceiling": T.MAX_BODY_BYTES,
        "timeout_s": T.READ_TIMEOUT_S,
        "redirect_followed": False,
        "credential": "none: keyless (Gate 3 V-6)",
        "fault": fault,
        # X-7: no `observations`, no `source_timestamp`, no
        # `source_timestamp_basis`. There is no adapter and no agreed shape.
    }
    if response is not None:
        body = response.body
        evidence.update({
            "response_status": response.status,
            "response_content_type": response.content_type,
            "response_body_bytes": len(body),
            "response_truncated": response.truncated,
            "response_body_sha256": hashlib.sha256(body).hexdigest(),
        })
        # X-6: verbatim, and not interpreted here. A body at the ceiling is
        # recorded truncated and is not evidence of the schema.
        evidence["response_body"] = (
            None if response.truncated else body.decode("utf-8", "replace"))

    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
    stamp = now.strftime("%Y%m%dT%H%M%SZ")
    path = EVIDENCE_DIR / f"govuk_single_fetch_{stamp}.json"
    path.write_text(json.dumps(evidence, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    redacted = {k: v for k, v in evidence.items() if k != "response_body"}
    print(json.dumps(redacted, indent=2, sort_keys=True))
    print(f"INFO evidence written to {path}")
    if fault is not None:
        print(f"FAIL transport: {fault}")
        return 1
    if response.truncated:
        print("FAIL the body reached the ceiling: recorded truncated, NOT parsed")
        return 1
    print("RESULT: OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
