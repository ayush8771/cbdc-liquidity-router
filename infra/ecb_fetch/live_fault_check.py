#!/usr/bin/env python3
"""Phase 3.7-L S2: the live-transport fault set, on REAL sockets and a REAL TLS
handshake, against LOCAL endpoints only.

    python infra/ecb_fetch/live_fault_check.py [--keep]

**This is the claim 3.3-L N-1, 3.4-L and 3.5-L all had to leave outstanding.**
Until now every fault in this project was raised in process by
`infra/testing/fake_ecb/`, which simulates the adapter-visible *consequence* of
a transport fault. Nothing had ever made a real connection fail. Here each fault
is produced by a real endpoint on this host: a real TLS handshake against a
certificate the trust store rejects, a real resolver failure, a real TCP reset
mid-body, a real 302 on the wire, and a real CONNECT refusal from the A-7 proxy.

**No provider request is made, and none can be** (owner decision Q-4,
exclusion 2): every endpoint is a loopback listener started by this script, and
the one real host is never named. The TLS material is generated at run time
OUTSIDE the checkout by `infra/scripts/gen_tls_cert.sh` and removed on exit
(Q-1, BL-1).

**The classification is read from the adapter's own report**, never from this
script's expectation (acceptance criterion 2): each case runs the shipped
`EcbFxAdapter` with the shipped `EcbHttpsTransport`, then reads
`adapter.last_fault` and `adapter.state`, and compares them with what the
in-process injector produced for the same fault in
`services/ingestion/tests/test_ecb_adapter.py`.

The positive control matters as much as the faults: a `good` certificate issued
by a CA this process trusts (through SSL_CERT_FILE, which the standard
verifying context already honours — no verification is ever disabled, T-7)
serves one clean publication and the adapter produces an observation. Without
it, "every fault failed" would be equally consistent with a harness that cannot
connect at all.

Exit status: 0 when every check passed, 1 on any failure.
"""
from __future__ import annotations

import argparse
import contextlib
import os
import shutil
import socket
import ssl
import struct
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
sys.path.insert(0, str(REPO / "services" / "ingestion"))
sys.path.insert(0, str(HERE))

from cbdc_ingestion.adapters.context import (  # noqa: E402
    AdapterContext, CancellationSignal, NullMetrics)
from cbdc_ingestion.adapters.ecb_fx import (  # noqa: E402
    SOURCE_ID, EcbFxAdapter, TargetCalendar, due_publication)
from cbdc_ingestion.clock import ManualClock  # noqa: E402
from ecb_https_transport import EcbHttpsTransport  # noqa: E402

GENERATOR = REPO / "infra" / "scripts" / "gen_tls_cert.sh"
# A weekday the shipped calendar covers and does not close, past 16:00 Frankfurt,
# so exactly one publication is due. The same instant the in-process set uses.
AT = "2026-12-04T17:00:00"
HOST = "localhost"
LOOPBACK = "127.0.0.1"
CSV = ("KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE\n"
       "EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,{day},1.0734\n")

# What the in-process injector produced for each fault, from
# test_ecb_adapter.py's own parameters. The live run must agree with these, and
# they are the only expectations in this file.
IN_PROCESS = {
    "tls": ("certificate_verification_failed", "failed_permanent"),
    "dns": ("dns_resolution_failed", "degraded"),
    "reset": ("connection_reset_mid_response", "degraded"),
    "redirect": ("redirect_not_allowed", "failed_permanent"),
    "egress": ("egress_host_not_allowed", "failed_permanent"),
}

results: list = []


def record(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'} {name}{(' — ' + detail) if detail else ''}", flush=True)


class _Sink:
    def __init__(self) -> None:
        self.observations: list = []
        self.quarantine: list = []
        self.faults: list = []

    def publish(self, channel: str, item) -> None:
        getattr(self, channel).append(item)


def ms(iso: str) -> int:
    return int(datetime.fromisoformat(iso).replace(tzinfo=timezone.utc).timestamp() * 1000)


def make_certs(root: Path) -> dict:
    """One directory per certificate kind, generated outside the checkout."""
    kinds = {}
    for kind in ("good", "expired", "wronghost", "untrusted"):
        out = root / kind
        subprocess.run(["bash", str(GENERATOR), str(out), kind, HOST],
                       check=True, capture_output=True, text=True)
        kinds[kind] = out
    return kinds


# --------------------------------------------------------------------- endpoints
class LocalTlsEndpoint:
    """A loopback TLS listener that answers one request per connection.

    `behaviour` is what it does once the handshake completes:
      "serve"    200 with one clean publication
      "redirect" 302 to another host, on the wire
      "reset"    headers and half a body, then an abortive close (a real RST)
    """

    def __init__(self, certdir: Path, behaviour: str = "serve") -> None:
        self.behaviour = behaviour
        self.context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        self.context.load_cert_chain(str(certdir / "server.crt"), str(certdir / "server.key"))
        self.listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self.listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.listener.bind(("127.0.0.1", 0))
        self.listener.listen(8)
        self.port = self.listener.getsockname()[1]
        self.stop = threading.Event()
        self.thread = threading.Thread(target=self._serve, daemon=True)
        self.thread.start()

    def _serve(self) -> None:
        while not self.stop.is_set():
            try:
                raw, _ = self.listener.accept()
            except OSError:
                return
            threading.Thread(target=self._one, args=(raw,), daemon=True).start()

    def _one(self, raw: socket.socket) -> None:
        try:
            raw.settimeout(10.0)
            try:
                tls = self.context.wrap_socket(raw, server_side=True)
            except (ssl.SSLError, OSError):
                # The client rejected the certificate. That IS the fault under
                # test; the server has nothing to report.
                raw.close()
                return
            with tls:
                try:
                    tls.recv(65536)
                except OSError:
                    return
                if self.behaviour == "redirect":
                    body = b""
                    head = ("HTTP/1.1 302 Found\r\n"
                            "Location: https://elsewhere.invalid/data\r\n"
                            "Content-Type: text/plain\r\n"
                            "Content-Length: 0\r\nConnection: close\r\n\r\n")
                    tls.sendall(head.encode("ascii") + body)
                    return
                if self.behaviour == "short":
                    # An ORDERLY close after a body shorter than the length promised: the
                    # other half of T-3, with a different cause. No error ever reaches the
                    # client, so only the Content-Length guard can refuse this one.
                    head = ("HTTP/1.1 200 OK\r\nContent-Type: text/csv\r\n"
                            "Content-Length: 4096\r\nConnection: close\r\n\r\n")
                    tls.sendall(head.encode("ascii") + b"KEY,FREQ,CURRENCY")
                    return
                if self.behaviour == "reset":
                    # The request is read and the connection is then ABORTED with
                    # NOTHING sent, while the client waits for the response. The TLS
                    # object is detached first — letting it close would send
                    # close_notify, which is an orderly end of stream and a different
                    # fault — and SO_LINGER with a zero timeout makes close() send a
                    # RST rather than a FIN.
                    #
                    # Aborting before any byte is deliberate, and the first attempt at
                    # this check is why. Sending headers and half a body first left the
                    # data in the client's receive buffer, and the RST was then
                    # delivered as a plain end of stream: the client classified the
                    # short body instead, so "a real reset was exercised" was an
                    # inference rather than a measurement. With nothing buffered, only
                    # a transport error can end this exchange, so if the RST does not
                    # arrive this check FAILS rather than passing for another reason.
                    fd = tls.detach()
                    bare = socket.socket(fileno=fd)
                    bare.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER,
                                    struct.pack("ii", 1, 0))
                    bare.close()
                    return
                day = str(due_publication(datetime.fromisoformat(AT).replace(tzinfo=timezone.utc),
                                          TargetCalendar.load()))
                body = CSV.format(day=day).encode("utf-8")
                head = (f"HTTP/1.1 200 OK\r\nContent-Type: text/csv\r\n"
                        f"Content-Length: {len(body)}\r\nConnection: close\r\n\r\n")
                tls.sendall(head.encode("ascii") + body)
        except OSError:
            return

    def close(self) -> None:
        self.stop.set()
        try:
            self.listener.close()
        except OSError:
            pass


def start_proxy(allow: str) -> tuple:
    """The shipped A-7 CONNECT proxy, with a TEST allowlist (Q-4)."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    process = subprocess.Popen(
        [sys.executable, "-u", str(HERE / "egress_proxy.py"), "--allow", allow,
         "--port", str(port), "--bind", LOOPBACK],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, text=True)
    # Polled on the socket, not on readline: a blocking read evaluates the deadline only
    # between lines, so a proxy that started but never printed would hang this script with
    # every listener up. The port answering is also the condition that actually matters.
    deadline = time.time() + 15
    while time.time() < deadline:
        if process.poll() is not None:
            break
        try:
            with socket.create_connection((LOOPBACK, port), timeout=0.5):
                return process, port
        except OSError:
            time.sleep(0.1)
    process.terminate()
    raise RuntimeError("the control proxy did not start")


# ----------------------------------------------------------------------- adapter
def run_adapter(transport) -> tuple:
    """One shipped-adapter cycle. Returns (observations, fault, state)."""
    adapter = EcbFxAdapter(calendar=TargetCalendar.load())
    adapter.attach(transport)
    context = AdapterContext(source_id=adapter.source_id, clock=ManualClock(ms(AT)),
                             sink=_Sink(), cancellation=CancellationSignal(),
                             metrics=NullMetrics())
    adapter.start(context)
    observations = adapter.produce()
    return observations, adapter.last_fault, adapter.state


@contextlib.contextmanager
def trusted(ca_file):
    """Trusts `ca_file` for the duration, through the variable the standard verifying
    context already honours. Nothing here disables verification — there is no flag that
    can (T-7) — and the previous value is restored on every path."""
    previous = os.environ.get("SSL_CERT_FILE")
    if ca_file is None:
        os.environ.pop("SSL_CERT_FILE", None)
    else:
        os.environ["SSL_CERT_FILE"] = str(ca_file)
    try:
        yield
    finally:
        if previous is None:
            os.environ.pop("SSL_CERT_FILE", None)
        else:
            os.environ["SSL_CERT_FILE"] = previous


def probe_tls(port: int, ca_file) -> str:
    """The verification message a real handshake produced, or "" if it SUCCEEDED.

    Read directly from OpenSSL rather than through the adapter, because the adapter
    maps every verification failure onto one reason code — which is correct for it and
    useless for telling one certificate defect from another.
    """
    context = ssl.create_default_context(cafile=None if ca_file is None else str(ca_file))
    try:
        with socket.create_connection((LOOPBACK, port), timeout=10) as raw:
            with context.wrap_socket(raw, server_hostname=HOST):
                return ""
    except ssl.SSLCertVerificationError as exc:
        return f"{exc.verify_message or ''} {exc}".strip()
    except (ssl.SSLError, OSError) as exc:
        return f"{exc.__class__.__name__}: {exc}"


def transport_for(port: int, *, host: str = HOST, proxy=None, allowlist=(HOST,)):
    return EcbHttpsTransport(host, allowlist=list(allowlist), proxy=proxy, port=port)


def check_case(label: str, key: str, transport) -> None:
    """Drives one case and compares the ADAPTER'S report with the in-process one."""
    expected_reason, expected_state = IN_PROCESS[key]
    observations, fault, state = run_adapter(transport)
    reason = None if fault is None else fault.reason
    fault_class = None if fault is None else str(fault.fault_class)
    record(f"{label}: nothing was stored — no partial or unvalidated value",
           observations == (), f"{len(observations)} observations")
    record(f"{label}: the adapter recorded a fault, and it reports "
           f"{expected_reason!r} as the in-process set did",
           reason == expected_reason, f"reason={reason} class={fault_class}")
    record(f"{label}: and the same adapter state, {expected_state}",
           state == expected_state, f"state={state}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--keep", action="store_true",
                        help="leave the generated TLS material in place (it expires in a day)")
    args = parser.parse_args()

    if shutil.which("bash") is None or shutil.which("openssl") is None:
        print("FAIL this check needs bash and openssl on PATH")
        return 1

    # System temp, which is outside the checkout. The generator refuses anything
    # inside it, so this is checked rather than trusted.
    root = Path(tempfile.mkdtemp(prefix="cbdc-37l-tls-"))
    endpoints: list = []
    proxy_process = None
    try:
        certs = make_certs(root)
        record("TLS material was generated outside the checkout",
               all((certs[k] / "server.crt").is_file() for k in certs)
               and REPO not in Path(certs["good"]).parents)
        # Exercised, not asserted from the title: the refusal is the control that keeps a
        # private key out of git history, so it is run rather than described.
        refused = subprocess.run(["bash", str(GENERATOR), str(REPO / "should-never-exist"),
                                  "good", HOST], capture_output=True, text=True)
        record("and the generator REFUSES a directory inside the checkout, leaving nothing behind",
               refused.returncode == 2 and not (REPO / "should-never-exist").exists(),
               f"exit={refused.returncode} {refused.stderr.strip()[:80]}")

        # ---- the positive control. Without it a failing fault proves nothing.
        good = LocalTlsEndpoint(certs["good"], "serve")
        endpoints.append(good)
        with trusted(certs["good"] / "ca.crt"):
            observations, fault, state = run_adapter(transport_for(good.port))
        record("POSITIVE CONTROL: a real TLS handshake to a trusted local endpoint "
               "succeeds and the adapter produces one observation",
               len(observations) == 1 and fault is None,
               f"state={state} fault={None if fault is None else fault.reason}")
        if observations:
            record("POSITIVE CONTROL: and the value is the published decimal string, unchanged",
                   observations[0].payload["rate"] == "1.0734",
                   str(observations[0].payload.get("rate")))

        # ---- T-1, three ways, each refused for ITS OWN defect.
        #
        # This milestone's review caught the trap here: with no CA trusted, all three
        # certificates fail identically on "unable to get local issuer certificate",
        # OpenSSL never reaches the expiry or the hostname, and the three checks would
        # pass just as well against a perfectly valid certificate. So `expired` and
        # `wronghost` are run with THEIR OWN ca.crt trusted — the chain verifies and the
        # refusal is the defect under test — while `untrusted` is run with none, which
        # is what makes it the unknown-issuer case. `verify` below asserts which defect
        # fired, so a refusal for the wrong reason cannot pass.
        for kind, ca_file, verify in (
            ("expired", certs["expired"] / "ca.crt", "expired"),
            ("wronghost", certs["wronghost"] / "ca.crt", "hostname mismatch"),
            # OpenSSL 1.1.1 says "self signed certificate"; 3.x says "self-signed". Either is
            # the unknown-issuer verdict, and nothing else produces it.
            ("untrusted", None, "self"),
        ):
            endpoint = LocalTlsEndpoint(certs[kind], "serve")
            endpoints.append(endpoint)
            message = probe_tls(endpoint.port, ca_file)
            record(f"T-1 ({kind}): the handshake really failed on {verify!r}, not on "
                   "something the trust store happened to reject first",
                   verify in message.lower(), message or "the handshake SUCCEEDED")
            with trusted(ca_file):
                check_case(f"T-1 live TLS handshake failure ({kind} certificate)", "tls",
                           transport_for(endpoint.port))

        # ---- T-2. A name that really does not resolve. `.invalid` is reserved
        #      for exactly this (RFC 2606), so no registry can ever answer it.
        #      Asserted rather than assumed: a resolver with a search domain or a
        #      captive portal could answer it, and then this would be the one check
        #      here that opens a connection to a third party. If it resolves, this
        #      fails and makes no connection.
        try:
            socket.getaddrinfo("no-such-host.invalid", 443)
            resolved = True
        except socket.gaierror:
            resolved = False
        record("T-2: the reserved name does NOT resolve on this machine, so nothing is "
               "contacted — every endpoint in this run is a local listener",
               not resolved, "it resolved: this resolver answers .invalid" if resolved else "")
        if not resolved:
            check_case("T-2 live DNS failure", "dns",
                       transport_for(443, host="no-such-host.invalid",
                                     allowlist=("no-such-host.invalid",)))

        with trusted(certs["good"] / "ca.crt"):
            # ---- T-3. A real RST part-way through the body, on a response that
            #      promises NO length — so only a transport error can classify it.
            reset = LocalTlsEndpoint(certs["good"], "reset")
            endpoints.append(reset)
            check_case("T-3 a real RST, with nothing buffered: only a transport error can "
                       "end this exchange", "reset", transport_for(reset.port))

            # ---- T-3's other half: an ORDERLY close after a short body. A different
            #      cause, refused by the Content-Length guard this milestone added.
            short = LocalTlsEndpoint(certs["good"], "short")
            endpoints.append(short)
            check_case("T-3b a clean close after a body shorter than its Content-Length",
                       "reset", transport_for(short.port))

            # ---- T-4. A real 302 on the wire. The client never reads Location.
            redirect = LocalTlsEndpoint(certs["good"], "redirect")
            endpoints.append(redirect)
            check_case("T-4 live redirect, refused rather than followed", "redirect",
                       transport_for(redirect.port))

        # ---- T-5. The shipped A-7 proxy, refusing a host off ITS allowlist.
        proxy_process, proxy_port = start_proxy("something-else.invalid")
        check_case("T-5 live egress refusal by the A-7 proxy", "egress",
                   transport_for(good.port, proxy=f"127.0.0.1:{proxy_port}"))
    finally:
        for endpoint in endpoints:
            endpoint.close()
        if proxy_process is not None:
            proxy_process.terminate()
        if not args.keep:
            shutil.rmtree(root, ignore_errors=True)

    failed = [name for name, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} live-transport checks as specified",
          flush=True)
    print(f"INFO source_id {SOURCE_ID}; every endpoint was a loopback listener started here, "
          "and no provider request was made", flush=True)
    if failed:
        print(f"RESULT: FAIL ({len(failed)} failing)", flush=True)
        return 1
    print("RESULT: OK", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
