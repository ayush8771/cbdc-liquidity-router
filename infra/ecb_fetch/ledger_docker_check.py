#!/usr/bin/env python3
"""The durable ceiling ledger, exercised in a container, with NO provider contact.

Run from the repository root. `--network none` is part of the evidence: the
container has no network at all, so no request to the ECB is possible, and the
check asserts that from inside.

    # 1. durable: the ledger survives a "restart" (a second adapter, same file)
    docker run --rm --network none \
      -v "$PWD/services/ingestion/cbdc_ingestion:/work/cbdc_ingestion:ro" \
      -v "$PWD/infra/ecb_fetch:/work/ecb_fetch:ro" \
      -v "$PWD/infra/testing:/work/testing:ro" \
      -v "$PWD/.ledger-check:/work/ledger" \
      -w /work python:3.10-alpine python -u ecb_fetch/ledger_docker_check.py durable

    # 2. fail closed: the same mount read-only must refuse to start
    docker run --rm --network none \
      -v "$PWD/services/ingestion/cbdc_ingestion:/work/cbdc_ingestion:ro" \
      -v "$PWD/infra/ecb_fetch:/work/ecb_fetch:ro" \
      -v "$PWD/infra/testing:/work/testing:ro" \
      -v "$PWD/.ledger-check:/work/ledger:ro" \
      -w /work python:3.10-alpine python -u ecb_fetch/ledger_docker_check.py readonly

Exits non-zero on any failed expectation.

**The response body.** The G-9 evidence file records the response's SHA-256 and
the normalized value, not the raw bytes. The body used here is therefore a
**reconstruction verified against that recorded hash** — 133 bytes, CRLF line
endings, SHA-256 `19ee5c1a…3021` — so it is byte-for-byte what the provider
returned on 5 December 2026, proved rather than asserted. It is fed to the
in-process injector. Nothing here reaches a network, and nothing here puts a
real value on an observation path.
"""
from __future__ import annotations

import hashlib
import sys
from datetime import date, datetime, timezone
from pathlib import Path

WORK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(WORK))
sys.path.insert(0, str(WORK / "testing"))
sys.path.insert(0, str(WORK / "ecb_fetch"))

from ceiling_ledger import CeilingLedger  # noqa: E402
from cbdc_ingestion.adapters.context import (  # noqa: E402
    AdapterContext, CancellationSignal, NullMetrics)
from cbdc_ingestion.adapters.ecb_fx import (  # noqa: E402
    DEFERRED_ALREADY_FETCHED, EcbFxAdapter, LedgerNotWritable, TargetCalendar)
from cbdc_ingestion.clock import ManualClock  # noqa: E402
from fake_ecb import FakeEcb, FakeResponse  # noqa: E402

LEDGER_DIR = Path("/work/ledger")
CAPTURED_SHA256 = "19ee5c1a9c344a54646cd448b60f3d3f7b481f78de244d5ce6f381e594733021"
CAPTURED_PUBLICATION = date(2026, 12, 4)
CAPTURED_RATE = "1.0801"
# 16:00 Frankfurt on the published date is 15:00 UTC; run an hour after it.
AT = "2026-12-04T16:00:00"

FAILURES = []


def check(name: str, ok: bool) -> None:
    print(f"{'PASS' if ok else 'FAIL'} {name}")
    if not ok:
        FAILURES.append(name)


def captured_body() -> bytes:
    """The provider's exact bytes, proved against the G-9 recorded hash."""
    body = (
        b"KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE\r\n"
        b"EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-12-04,1.0801\r\n"
    )
    digest = hashlib.sha256(body).hexdigest()
    if digest != CAPTURED_SHA256 or len(body) != 133:
        raise SystemExit(
            f"the reconstructed body is not the captured one: {len(body)} bytes, sha256 {digest}")
    return body


def ms(iso: str) -> int:
    return int(datetime.fromisoformat(iso).replace(tzinfo=timezone.utc).timestamp() * 1000)


def build(ledger, body: bytes):
    """An adapter on a manual clock, driven by the in-process injector."""
    adapter = EcbFxAdapter(
        transport=FakeEcb(steps=[lambda path, publication: FakeResponse(body=body)]),
        calendar=TargetCalendar.load(),
        ledger=ledger,
    )
    context = AdapterContext(source_id=adapter.source_id, clock=ManualClock(ms(AT)),
                             sink=_Sink(), cancellation=CancellationSignal(),
                             metrics=NullMetrics())
    adapter.start(context)
    return adapter, context


class _Sink:
    def __init__(self) -> None:
        self.observations: list = []
        self.quarantine: list = []
        self.faults: list = []

    def publish(self, channel: str, item) -> None:
        getattr(self, channel).append(item)


def check_no_network_exists() -> None:
    """`--network none`, asserted from inside — and asserted WITHOUT dialling.

    This reads the kernel's routing table. It deliberately does **not** try to
    connect anywhere to find out: a connection attempt to the provider would
    itself be contact with the provider, which is exactly what this check is
    supposed to prove did not happen, and it would succeed the moment someone
    ran the container without `--network none`.

    With `--network none` the container has no interface but `lo` and no
    default route; with a network it has `eth0` and a default route. Verified
    both ways on 5 December 2026.
    """
    route = Path("/proc/net/route")
    if not route.is_file():
        check("the routing table is readable (this check needs Linux)", False)
        return
    rows = [line.split() for line in route.read_text().strip().splitlines()[1:]]
    interfaces = sorted({row[0] for row in rows if row})
    default_route = [row for row in rows if len(row) > 1 and row[1] == "00000000"]
    check(f"the container has no external interface (found {interfaces or ['none']})",
          all(name == "lo" for name in interfaces))
    check("the container has no default route, so no provider contact is possible",
          not default_route)


def run_durable() -> None:
    body = captured_body()
    check("the body matches the G-9 recorded sha256", True)
    path = LEDGER_DIR / "ecb_ceiling_ledger.json"

    first, _ = build(CeilingLedger(path), body)
    observations = first.produce()
    check("the first adapter fetched one observation", len(observations) == 1)
    if observations:
        payload = observations[0].payload
        check(f"the figure is carried through unmodified ({payload.get('rate')})",
              payload.get("rate") == CAPTURED_RATE
              and payload.get("publication_date") == CAPTURED_PUBLICATION.isoformat())
    check("the first adapter made one request", first.transport_calls == 1)
    check("the ledger file exists on the mount", path.is_file())

    # The restart: a second adapter, same file, same publication.
    second, context = build(CeilingLedger(path), body)
    check("the restarted adapter loaded the spent publication",
          second.fetched_publications == {CAPTURED_PUBLICATION})
    check("the restarted adapter loaded the day's spend", second.requests_today == 1)
    check("the restarted adapter produced nothing", second.produce() == ())
    check("the restarted adapter made NO request", second.transport_calls == 0)
    check("and counted the refusal", second.deferrals[DEFERRED_ALREADY_FETCHED] == 1)
    for _ in range(3):
        context.clock.advance_ms(60_000)
        second.produce()
    check("repeated cycles still made no request", second.transport_calls == 0)


def run_readonly() -> None:
    """A read-only mount must refuse at construction, before any request."""
    path = LEDGER_DIR / "ecb_ceiling_ledger.json"
    check("the ledger mount is present", LEDGER_DIR.is_dir())
    try:
        build(CeilingLedger(path), captured_body())
        check("an unwritable ledger refuses to start", False)
    except LedgerNotWritable as exc:
        check(f"an unwritable ledger refuses to start ({exc.__class__.__name__})", True)


def main(argv) -> int:
    mode = argv[1] if len(argv) > 1 else ""
    if mode not in ("durable", "readonly"):
        print("usage: ledger_docker_check.py durable|readonly")
        return 2
    check_no_network_exists()
    if FAILURES:
        # Not a soft failure: without the isolation this check claims, nothing
        # it reports afterwards means anything.
        print("\nRESULT: FAILED (no network isolation; run it with --network none)")
        return 2
    if mode == "durable":
        run_durable()
    else:
        run_readonly()
    print(f"\nRESULT: {'OK' if not FAILURES else 'FAILED'} ({len(FAILURES)} failing)")
    return 1 if FAILURES else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
