"""C-4: the GOV.UK adapter's fault set T-1 to T-6, against a LOCAL in-process
injector.

No network and no provider: the injector raises or returns in process, and the
classification is read from **the adapter's own report** (`last_fault`), never
from the test's own idea of what should have happened. The faults are the same
six 3.3-L's ECB adapter is checked on, so the two real sources are held to one
standard.

**These faults are SIMULATED.** A real TLS handshake failure, a real DNS
failure, a real socket reset and redirect following on the wire are the
live-transport set, exercised for the ECB source in 3.7-L S2 and **still
outstanding for this one** -- recorded as such, not implied by these passes.
"""
from __future__ import annotations

from datetime import datetime, timezone

import pytest
from cbdc_ingestion.adapters.context import (AdapterContext, CancellationSignal,
                                             NullMetrics)
from cbdc_ingestion.adapters.faults import FaultClass
from cbdc_ingestion.adapters.govuk_bank_holidays import (RESOURCE_PATH, SOURCE_ID,
                                                         GovUkBankHolidaysAdapter)

from tests.govuk_fixture import FakeGovUk, FakeResponse, body

NOW = datetime(2026, 12, 6, 15, 0, 0, tzinfo=timezone.utc)
YEARS = (2026, 2027)

# T-1 to T-5 are transport failures, reported by the client with a reason the
# adapter classifies. T-6 is a response the adapter itself must refuse.
TRANSPORT_FAULTS = [
    ("T-1", "tls_handshake_failed", FaultClass.TRANSIENT_NETWORK),
    ("T-2", "dns_resolution_failed", FaultClass.TRANSIENT_NETWORK),
    ("T-3", "connection_reset_mid_response", FaultClass.TRANSIENT_NETWORK),
    ("T-4", "redirect_refused", FaultClass.CONTRACT_VIOLATION),
    ("T-5", "egress_host_not_allowed", FaultClass.CONTRACT_VIOLATION),
    ("T-1b", "certificate_verification_failed", FaultClass.CONTRACT_VIOLATION),
]


class InjectedClientFailure(Exception):
    """What the real HTTPS client raises: an exception carrying a `reason`."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


class _Clock:
    def __init__(self, moment: datetime) -> None:
        self.moment = moment

    def now_ms(self) -> int:
        return int(self.moment.timestamp() * 1000)


class _Sink:
    def __init__(self) -> None:
        self.observations: list = []
        self.quarantine: list = []
        self.faults: list = []

    def publish(self, channel: str, item) -> None:
        getattr(self, channel).append(item)


def running(steps, moment: datetime = NOW):
    adapter = GovUkBankHolidaysAdapter()
    adapter.attach(FakeGovUk(steps=steps))
    adapter.start(AdapterContext(source_id=SOURCE_ID, clock=_Clock(moment), sink=_Sink(),
                                 cancellation=CancellationSignal(), metrics=NullMetrics()))
    return adapter


@pytest.mark.parametrize("label,reason,expected", TRANSPORT_FAULTS,
                         ids=[f"{label}-{reason}" for label, reason, _c in TRANSPORT_FAULTS])
def test_a_transport_fault_is_classified_from_the_adapters_own_report(label, reason, expected):
    def step(path):
        assert path == RESOURCE_PATH
        return InjectedClientFailure(reason)

    adapter = running([step])
    assert adapter.produce() == ()          # no partial and no unvalidated value
    fault = adapter.last_fault             # the adapter's own report, not ours
    assert fault is not None, label
    assert fault.reason == reason, label
    assert fault.fault_class is expected, f"{label}: {fault.fault_class}"


def test_an_unknown_client_reason_is_transient_not_permanent():
    """A client that grows a new reason must not retire the source silently."""
    adapter = running([lambda path: InjectedClientFailure("something_new")])
    adapter.produce()
    assert adapter.last_fault.fault_class is FaultClass.TRANSIENT_NETWORK


@pytest.mark.parametrize("response,reason,klass", [
    (FakeResponse(status=500), "unexpected_status_500", FaultClass.PROVIDER_UNAVAILABLE),
    (FakeResponse(status=429), "unexpected_status_429", FaultClass.PROVIDER_UNAVAILABLE),
    (FakeResponse(status=301), "unexpected_status_301", FaultClass.PROVIDER_UNAVAILABLE),
    (FakeResponse(content_type="text/html"), "unexpected_content_type",
     FaultClass.CONTRACT_VIOLATION),
    (FakeResponse(truncated=True), "response_truncated", FaultClass.CONTRACT_VIOLATION),
    (FakeResponse(body=b"{}"), "division_set_unexpected", FaultClass.CONTRACT_VIOLATION),
    (FakeResponse(body=b"not json"), "body_not_json", FaultClass.CONTRACT_VIOLATION),
    (FakeResponse(body=body(years=(2026,))), "coverage_insufficient",
     FaultClass.CONTRACT_VIOLATION),
])
def test_t6_a_response_the_adapter_must_refuse_yields_no_value(response, reason, klass):
    """T-6: never a best-effort parse, and the reason is the adapter's own."""
    adapter = running([lambda path: response])
    assert adapter.produce() == ()
    assert adapter.last_fault is not None
    assert adapter.last_fault.reason == reason
    assert adapter.last_fault.fault_class is klass


def test_a_fault_does_not_spend_the_daily_ceiling_twice_in_one_day():
    """A failed attempt still counts: the ceiling bounds REQUESTS, not successes."""
    transport = FakeGovUk(steps=[lambda path: InjectedClientFailure("dns_resolution_failed")])
    adapter = GovUkBankHolidaysAdapter()
    adapter.attach(transport)
    adapter.start(AdapterContext(source_id=SOURCE_ID, clock=_Clock(NOW), sink=_Sink(),
                                 cancellation=CancellationSignal(), metrics=NullMetrics()))
    adapter.produce()
    adapter.produce()
    assert transport.calls == [RESOURCE_PATH]
    assert adapter.deferrals["deferred_daily_ceiling"] == 1


def test_a_recovery_after_a_fault_produces_a_full_document():
    """The next day's cycle works: a fault is not a terminal state here."""
    steps = [lambda path: InjectedClientFailure("tls_handshake_failed"),
             lambda path: FakeResponse(body=body(years=YEARS))]
    adapter = running(steps)
    assert adapter.produce() == ()
    adapter._context.clock.moment = NOW.replace(day=7)
    items = adapter.produce()
    assert items and all(i.source_timestamp_basis == "retrieved" for i in items)
