#!/usr/bin/env python3
"""**G-9: the single authorized ECB fetch.** One request, recorded.

Phase 3.3-L. Run **once**, by hand, after S5's fault set and A-7's egress checks
pass, inside the confined network:

    docker compose -f infra/compose.ecb-egress.yaml run --rm ecb-fetch

What it does, and nothing else:

1. loads the **shipped** registry record for `ecb.fx.reference` and refuses to
   continue unless its Gate 3 decision is `active` and its host is the one
   allowlisted host — the same validation the service applies at startup;
2. builds the **shipped** adapter (`cbdc_ingestion.adapters.ecb_fx`), so the
   fetch exercises the reviewed logic rather than a copy of it;
3. injects the real HTTPS transport, which reaches the provider only through the
   A-7 proxy;
4. performs **one** cycle and stops. The ceiling in the adapter allows one fetch
   per publication, and this process exits after one;
5. writes an evidence file: the request, the response status and content type,
   the body's size and hash, the parsed figure, the derived timestamp, and the
   normalized observation. **No credential exists to redact** — the interface is
   keyless.

**It writes nothing to any database and constructs no envelope.** Admitting a
real row needs the store path, which R-2 leaves unchanged: valid events follow
the approved validation path and invalid ones stay quarantined, with no
automatic release. This runner is the provider contact and its record, no more.
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
# The adapter package is mounted read-only beside this script by the Compose
# file; on a developer machine it is in the repository.
for candidate in (HERE.parent, Path("/work"), HERE.parents[1] / "services" / "ingestion"):
    if (candidate / "cbdc_ingestion").is_dir():
        sys.path.insert(0, str(candidate))
        break
sys.path.insert(0, str(HERE))

from cbdc_ingestion.adapters.context import (  # noqa: E402
    AdapterContext, CancellationSignal, NullMetrics)
from cbdc_ingestion.adapters.ecb_fx import (  # noqa: E402
    SERIES_PATH, SOURCE_ID, EcbFxAdapter, due_publication)
from cbdc_ingestion.adapters.registry import load_registry  # noqa: E402
from cbdc_ingestion.clock import SystemClock  # noqa: E402
from ceiling_ledger import CeilingLedger  # noqa: E402
from ecb_https_transport import ClientFailure, EcbHttpsTransport  # noqa: E402

EVIDENCE_DIR = Path(os.environ.get("ECB_EVIDENCE_DIR", "/work/evidence"))


class _Sink:
    """Collects, and does nothing else. The service owns the real sink."""

    def __init__(self) -> None:
        self.observations: list = []
        self.quarantine: list = []
        self.faults: list = []

    def publish(self, channel: str, item) -> None:
        getattr(self, channel).append(item)


def main() -> int:
    record = load_registry().record_for(SOURCE_ID)
    if record is None:
        print(f"FAIL no registry record for {SOURCE_ID}")
        return 2
    # The same refusals the service applies, re-asserted here: this process
    # performs the one provider contact, so it checks rather than assumes.
    checks = [
        ("the record is active", record.status == "active"),
        ("the Gate 3 decision is active", (record.gate3_decision_ref or {}).get("status") == "active"),
        ("the provenance class is real", record.provenance_class == "real"),
        ("the transport is scheduled", record.transport == "scheduled"),
        ("there is exactly one allowlisted host", len(record.egress_allowlist) == 1),
        ("no credential is configured", record.credential_ref is None),
        ("the timestamp basis is published", record.timestamp_basis == "published"),
        ("the source is never live", record.freshness_profile.live_max_age_ms is None),
    ]
    for name, ok in checks:
        print(f"{'PASS' if ok else 'FAIL'} {name}")
    if not all(ok for _name, ok in checks):
        return 2

    host = record.egress_allowlist[0]
    proxy = os.environ.get("ECB_EGRESS_PROXY") or None
    allowed = (os.environ.get("ECB_EGRESS_ALLOW") or host).split(",")
    if host not in [h.strip() for h in allowed]:
        print(f"FAIL the record's host is not the allowlisted one: {host}")
        return 2
    print(f"PASS the host and the egress allowlist agree ({host}); proxy={proxy or 'none'}")

    # The D-G3-7 counters live in the evidence volume, which is the only
    # writable path here, so a re-run of this container cannot spend a second
    # request for a publication it already fetched. Deleting the ledger is a
    # deliberate act, not a restart.
    adapter = EcbFxAdapter(
        plausibility={"min": record.plausibility["ranges"]["fx_rate:EUR/USD/mid"]["min"],
                      "max": record.plausibility["ranges"]["fx_rate:EUR/USD/mid"]["max"]},
        ledger=CeilingLedger(EVIDENCE_DIR / "ecb_ceiling_ledger.json"),
    )
    transport = EcbHttpsTransport(host, allowlist=record.egress_allowlist, proxy=proxy)
    adapter.attach(transport)
    clock = SystemClock()
    context = AdapterContext(source_id=adapter.source_id, clock=clock, sink=_Sink(),
                             cancellation=CancellationSignal(), metrics=NullMetrics())
    adapter.start(context)

    now = datetime.now(timezone.utc)
    publication = due_publication(now, adapter.calendar)
    print(f"INFO now={now.isoformat()} due_publication={publication}")
    if publication is None:
        print("FAIL no publication is due: nothing to fetch")
        return 3

    observations = adapter.produce()
    evidence = {
        "milestone": "3.3-L",
        "grant": "G-9, owner grant of 5 December 2026",
        "run_at": now.isoformat(),
        "source_id": SOURCE_ID,
        "host": host,
        "series_path": SERIES_PATH,
        "via_proxy": proxy is not None,
        "requested_publication": publication.isoformat(),
        "requests": transport.requests,
        "transport_calls": adapter.transport_calls,
        "requests_today": adapter.requests_today,
        "state": adapter.state,
        "absence": adapter.absence,
        "suspended_reason": adapter.suspended_reason,
        "deferrals": {k: v for k, v in adapter.deferrals.items() if v},
        "fault": None if adapter.last_fault is None else {
            "class": str(adapter.last_fault.fault_class),
            "reason": adapter.last_fault.reason,
        },
        "observations": [],
        "credential": "none: the interface is keyless (Gate 3 V-7)",
    }
    for observation in observations:
        evidence["observations"].append({
            "event_type": observation.event_type,
            "subject": list(observation.subject),
            "payload": observation.payload,
            "source_timestamp_ms": observation.source_timestamp_ms,
            "source_timestamp": datetime.fromtimestamp(
                observation.source_timestamp_ms / 1000, tz=timezone.utc).isoformat(),
            "source_timestamp_basis": observation.source_timestamp_basis,
        })
    body = None if transport.last_response is None else transport.last_response.body
    if transport.last_response is not None:
        evidence["response_status"] = transport.last_response.status
        evidence["response_content_type"] = transport.last_response.content_type
        evidence["response_truncated"] = transport.last_response.truncated
    if body is not None:
        evidence["response_body_sha256"] = hashlib.sha256(body).hexdigest()
        evidence["response_body_bytes"] = len(body)

    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
    stamp = now.strftime("%Y%m%dT%H%M%SZ")
    path = EVIDENCE_DIR / f"ecb_single_fetch_{stamp}.json"
    path.write_text(json.dumps(evidence, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps(evidence, indent=2, sort_keys=True))
    print(f"INFO evidence written to {path}")

    if not observations:
        print("FAIL the fetch produced no observation")
        return 1
    print(f"PASS one observation: EUR/USD {observations[0].payload['rate']} "
          f"published {observations[0].payload['publication_date']}")
    print("RESULT: OK")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except ClientFailure as failure:
        print(f"FAIL transport: {failure.reason}")
        raise SystemExit(1) from None
