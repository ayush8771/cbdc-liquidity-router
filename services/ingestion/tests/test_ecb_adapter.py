"""Phase 3.3-L S3 and S5: the ECB adapter's own behaviour, and the fault set.

**No network here.** Every case drives the adapter through the in-process
`infra/testing/fake_ecb` script, on the injected manual clock, so the suite runs
in milliseconds and gives the same answer on every machine. T-1 to T-6 are the
authorization's transport fault set, exercised against that injector **before**
any provider contact.
"""
from __future__ import annotations

import json
import sys
from datetime import date, datetime, timezone
from pathlib import Path

import pytest

from cbdc_ingestion.adapters.context import AdapterContext, CancellationSignal, NullMetrics
from cbdc_ingestion.adapters.ecb_fx import (
    ABSENCE_EXPECTED,
    ABSENCE_NONE,
    DEFERRED_ALREADY_FETCHED,
    DEFERRED_CLOSING_DAY,
    DEFERRED_DAILY_CEILING,
    DEFERRED_NOT_DUE,
    DEFERRED_RETRY_CEILING,
    DEFERRED_SUSPENDED,
    MAX_REQUESTS_PER_DAY,
    MAX_RETRIES_PER_PUBLICATION,
    SERIES_KEY,
    SERIES_PATH,
    CalendarUnknown,
    EcbFxAdapter,
    LedgerNotWritable,
    TargetCalendar,
    due_publication,
    frankfurt_offset_hours,
    parse_csv,
    publication_instant,
)
from cbdc_ingestion.adapters.faults import AdapterFault, FaultClass
from cbdc_ingestion.clock import ManualClock

INFRA = Path(__file__).resolve().parents[3] / "infra"
sys.path.insert(0, str(INFRA / "testing"))
# The ceiling ledger is outside the package on purpose: the package writes no
# file (test_boundary.py). It is injected, like the transport.
sys.path.insert(0, str(INFRA / "ecb_fetch"))
from ceiling_ledger import CeilingLedger, LedgerUnreadable  # noqa: E402
from fake_ecb import ClientFailure, FakeEcb, FakeResponse, clean_csv  # noqa: E402

CALENDAR = TargetCalendar.load()


def ms(iso: str) -> int:
    return int(datetime.fromisoformat(iso).replace(tzinfo=timezone.utc).timestamp() * 1000)


class _Sink:
    def __init__(self) -> None:
        self.observations: list = []
        self.quarantine: list = []
        self.faults: list = []

    def publish(self, channel: str, item) -> None:
        getattr(self, channel).append(item)


def make(steps, *, at: str = "2026-12-03T17:00:00", calendar: TargetCalendar = CALENDAR,
         ledger=None):
    """An started adapter on a manual clock at `at` (UTC), with `steps` scripted."""
    adapter = EcbFxAdapter(transport=FakeEcb(steps=list(steps)), calendar=calendar,
                           ledger=ledger)
    context = AdapterContext(source_id=adapter.source_id, clock=ManualClock(ms(at)),
                             sink=_Sink(), cancellation=CancellationSignal(),
                             metrics=NullMetrics())
    adapter.start(context)
    return adapter, context


def serving(rate: str = "1.0734"):
    """A script that serves whatever publication is asked for, at `rate`."""
    return [lambda path, publication: FakeResponse(body=clean_csv(publication, rate))]


# ------------------------------------------------------------------ the calendar
def test_the_shipped_calendar_carries_the_verified_closing_days():
    """D-G3-8's calendar is **configuration**. These are the dates read from the
    ECB's published calendar on 5 December 2026 under the owner's
    documentation-only authorization, and nothing here is inferred."""
    for day in ("2026-01-01", "2026-04-03", "2026-04-06", "2026-05-01",
                "2026-12-25", "2026-12-26",
                "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-01",
                "2027-12-25", "2027-12-26"):
        assert CALENDAR.is_closing_day(date.fromisoformat(day)), day
    # An ordinary working day is not a closing day.
    assert not CALENDAR.is_closing_day(date(2026, 12, 4))
    assert not CALENDAR.is_closing_day(date(2027, 3, 25))


def test_weekends_are_a_rule_not_a_calendar_entry():
    assert CALENDAR.is_closing_day(date(2026, 12, 5))   # Saturday
    assert CALENDAR.is_closing_day(date(2026, 12, 6))   # Sunday
    assert not CALENDAR.is_closing_day(date(2026, 12, 7))


def test_a_year_the_calendar_does_not_cover_is_refused_not_assumed():
    """Guessing would fetch on a day the ECB was closed and then read the
    missing publication as a fault."""
    with pytest.raises(CalendarUnknown, match="does not cover"):
        CALENDAR.is_closing_day(date(2028, 1, 4))


# ------------------------------------------------- the publication time (A-3)
@pytest.mark.parametrize("day, expected_utc", [
    # Winter: 16:00 CET is 15:00 UTC.
    ("2026-12-04", "2026-12-04T15:00:00+00:00"),
    ("2027-01-04", "2027-01-04T15:00:00+00:00"),
    # Summer: 16:00 CEST is 14:00 UTC.
    ("2026-06-15", "2026-06-15T14:00:00+00:00"),
    # The switch days themselves, pinned: last Sunday of March and of October.
    ("2026-03-30", "2026-03-30T14:00:00+00:00"),
    ("2026-10-23", "2026-10-23T14:00:00+00:00"),
    ("2026-10-26", "2026-10-26T15:00:00+00:00"),
])
def test_the_publication_instant_is_1600_frankfurt_in_utc(day, expected_utc):
    assert publication_instant(date.fromisoformat(day)).isoformat() == expected_utc


def test_the_offset_rule_matches_the_eu_switch():
    assert frankfurt_offset_hours(datetime(2026, 3, 29, 0, 30, tzinfo=timezone.utc)) == 1
    assert frankfurt_offset_hours(datetime(2026, 3, 29, 1, 30, tzinfo=timezone.utc)) == 2
    assert frankfurt_offset_hours(datetime(2026, 10, 25, 0, 30, tzinfo=timezone.utc)) == 2
    assert frankfurt_offset_hours(datetime(2026, 10, 25, 1, 30, tzinfo=timezone.utc)) == 1


def test_the_timestamp_is_the_same_on_a_refetch_restart_or_replay():
    """A-3: age is evaluated on the value, not on arrival, so the identity of a
    publication cannot change with when it was fetched."""
    first = publication_instant(date(2026, 12, 4))
    again = publication_instant(date(2026, 12, 4))
    assert first == again
    fresh = EcbFxAdapter(transport=FakeEcb(steps=serving()), calendar=CALENDAR)
    one = fresh.normalize(parse_csv(clean_csv("2026-12-04")))
    two = fresh.normalize(parse_csv(clean_csv("2026-12-04")))
    assert one.source_timestamp_ms == two.source_timestamp_ms == int(first.timestamp() * 1000)
    assert one.source_timestamp_basis == "published"


# ------------------------------------------------------------ what is due (A-2)
def test_the_newest_published_rate_is_due_after_1600_frankfurt():
    before = datetime(2026, 12, 4, 14, 59, tzinfo=timezone.utc)
    after = datetime(2026, 12, 4, 15, 1, tzinfo=timezone.utc)
    assert due_publication(before, CALENDAR) == date(2026, 12, 3)
    assert due_publication(after, CALENDAR) == date(2026, 12, 4)


def test_a_weekend_is_served_by_fridays_publication():
    sunday = datetime(2026, 12, 6, 12, 0, tzinfo=timezone.utc)
    assert due_publication(sunday, CALENDAR) == date(2026, 12, 4)


def test_a_run_of_closing_days_is_skipped():
    """25 and 26 December 2026 are closing days and 27 is a Sunday, so the
    publication due on the 28th is still the 24th's."""
    monday = datetime(2026, 12, 28, 12, 0, tzinfo=timezone.utc)
    assert due_publication(monday, CALENDAR) == date(2026, 12, 24)


# ------------------------------------------------------- expected absence (A-5)
def test_a_closing_day_is_expected_absence_and_no_new_publication_is_due():
    """A-5, D-G3-8: nothing NEW was published, which is not an outage.

    It does **not** mean nothing is available. On 25 December 2026, a closing
    day, the newest publication is the 24th's, and a service that had not
    fetched it must still be able to. A gate that returned here would have made
    a service started over a weekend refuse to fetch until Monday.
    """
    adapter, context = make(serving(), at="2026-12-25T17:00:00")
    observations = adapter.produce()
    assert adapter.absence == ABSENCE_EXPECTED, "expected, never an outage (D-G3-8)"
    assert adapter.deferrals[DEFERRED_CLOSING_DAY] == 1
    assert adapter.state in ("starting", "running"), "a closed source is not a failing source"
    assert adapter.last_fault is None
    # The 24th's publication is what is available, and it is fetched once.
    assert len(observations) == 1
    assert observations[0].payload["publication_date"] == "2026-12-24"
    context.clock.advance_ms(3_600_000)
    assert adapter.produce() == (), "and not again: one fetch per publication"
    assert adapter.transport_calls == 1
    assert adapter.absence == ABSENCE_EXPECTED, "still a closing day"


def test_a_closing_day_with_the_publication_already_held_makes_no_request():
    """The same day, once the available publication has been fetched: no new
    publication is due, so there is nothing to ask for."""
    adapter, context = make(serving(), at="2026-12-24T17:00:00")
    assert len(adapter.produce()) == 1, "Christmas Eve is a working day in this calendar"
    context.clock.advance_ms(24 * 60 * 60 * 1000)  # into the 25th, a closing day
    assert adapter.produce() == ()
    assert adapter.absence == ABSENCE_EXPECTED
    assert adapter.transport_calls == 1, "no request on the closing day"


def test_age_is_not_corrected_for_a_weekend():
    """The threshold is NOT widened to hide weekends: Friday's value genuinely
    is a day and a half old by Sunday, and the adapter does nothing about it."""
    friday = publication_instant(date(2026, 12, 4))
    sunday = datetime(2026, 12, 6, 12, 0, tzinfo=timezone.utc)
    age_ms = int((sunday - friday).total_seconds() * 1000)
    assert age_ms > 129_600_000, "stale by the approved 1.5-day threshold"


def test_before_the_first_publication_of_a_covered_window_nothing_is_due():
    adapter, _ = make(serving(), at="2026-01-01T10:00:00")
    assert adapter.produce() == ()
    assert adapter.absence == ABSENCE_EXPECTED
    assert adapter.deferrals[DEFERRED_CLOSING_DAY] == 1


# --------------------------------------------------------- the clean path (A-4)
def test_one_clean_fetch_yields_the_published_decimal_string_unchanged():
    adapter, _ = make(serving("1.07340"))
    observations = adapter.produce()
    assert len(observations) == 1
    observation = observations[0]
    assert observation.event_type == "fx_rate"
    assert observation.subject == ("EUR", "USD", "mid")
    assert observation.payload["rate"] == "1.07340", "the trailing zero is significant"
    assert isinstance(observation.payload["rate"], str)
    assert observation.payload["base_currency"] == "EUR"
    assert observation.payload["quote_currency"] == "USD"
    assert observation.payload["publication_date"] == "2026-12-03"
    assert observation.source_timestamp_basis == "published"
    assert adapter.transport.calls == [{"path": SERIES_PATH, "publication": "2026-12-03"}]


def test_the_request_names_one_series_and_only_one():
    """X-1: one pair, one frequency, not a template."""
    assert SERIES_PATH.endswith("/EXR/D.USD.EUR.SP00.A")
    assert SERIES_KEY == "EXR.D.USD.EUR.SP00.A"


def test_a_crossed_inverted_or_rescaled_value_is_never_produced():
    """L-C3 and X-2: the figure is carried, never derived."""
    adapter, _ = make(serving("1.0734"))
    observation = adapter.produce()[0]
    assert observation.payload["rate"] == "1.0734"
    # No inversion, no scaling, no crossing: the only numeric field is the one
    # the provider published.
    numeric = [key for key, value in observation.payload.items()
               if isinstance(value, str) and value.replace(".", "", 1).isdigit()]
    assert numeric == ["rate"]


# ------------------------------------------------------------- the ceiling (D-G3-7)
def test_one_fetch_per_publication_and_no_more():
    adapter, context = make(serving())
    assert len(adapter.produce()) == 1
    for _ in range(5):
        context.clock.advance_ms(60_000)
        assert adapter.produce() == ()
    assert adapter.transport_calls == 1
    assert adapter.deferrals[DEFERRED_ALREADY_FETCHED] == 5


def test_the_daily_request_ceiling_is_enforced_against_a_counter():
    """Six requests in a day, then nothing, even with failures driving retries."""
    adapter, context = make([ClientFailure("tls_handshake_failed")])
    for _ in range(40):
        context.clock.advance_ms(600_000)
        adapter.produce()
        if adapter.state == "failed_permanent":
            break
    assert adapter.transport_calls <= MAX_REQUESTS_PER_DAY, adapter.transport_calls


def test_the_retry_ceiling_admits_the_initial_attempt_and_three_retries():
    """D-G3-7's "<= 3 retries", pinned, because nothing pinned it before.

    `retries_this_publication` counts **failed attempts**, so the guard's `>`
    admits the initial attempt plus `MAX_RETRIES_PER_PUBLICATION` retries and
    refuses the next. A `>=` here would silently cut the allowance to two
    retries; this test is what would catch that.
    """
    adapter, context = make([ClientFailure("connect_timeout")])
    for _ in range(40):
        context.clock.advance_ms(600_000)
        adapter.produce()
        if adapter.state == "failed_permanent":
            break
        if adapter.deferrals[DEFERRED_RETRY_CEILING] > 0:
            break
    assert adapter.transport_calls == 1 + MAX_RETRIES_PER_PUBLICATION
    assert adapter.retries_this_publication == 1 + MAX_RETRIES_PER_PUBLICATION
    assert adapter.deferrals[DEFERRED_RETRY_CEILING] >= 1
    assert adapter.transport_calls <= MAX_REQUESTS_PER_DAY, "the daily ceiling still bounds it"


# ------------------------------------------- the ceiling survives a restart (D-G3-7)
def test_without_a_ledger_the_counters_are_process_state():
    """The documented default, stated so the ledger's purpose is unambiguous."""
    first, _ = make(serving())
    assert len(first.produce()) == 1
    second, _ = make(serving())
    assert second.fetched_publications == set()
    assert second.requests_today == 0


def test_a_ledger_stops_a_restart_buying_a_second_fetch(tmp_path):
    """The restart bypass: the counters were process state, so a crash loop
    re-fetched the same publication once per restart and reset the daily budget
    with it. No provider request is made here — the transport is the injector."""
    path = tmp_path / "ledger.json"
    first, _ = make(serving(), ledger=CeilingLedger(path))
    assert len(first.produce()) == 1
    assert first.transport_calls == 1

    restarted, context = make(serving(), ledger=CeilingLedger(path))
    assert restarted.fetched_publications == {date(2026, 12, 3)}
    assert restarted.requests_today == 1, "the day's budget is not handed back"
    assert restarted.produce() == ()
    assert restarted.transport_calls == 0, "a restart made no request at all"
    assert restarted.deferrals[DEFERRED_ALREADY_FETCHED] == 1
    for _ in range(3):
        context.clock.advance_ms(60_000)
        assert restarted.produce() == ()
    assert restarted.transport_calls == 0


def test_the_ledger_spends_a_request_before_it_is_made(tmp_path):
    """Written BEFORE the request, so a crash mid-request still spends it: the
    alternative hands a free attempt back on every crash."""
    path = tmp_path / "ledger.json"

    def crash(path_, publication):
        raise RuntimeError("the process died mid-request")

    adapter, _ = make([crash], ledger=CeilingLedger(path))
    assert adapter.produce() == ()
    assert adapter.last_fault is not None
    stored = json.loads(path.read_text(encoding="utf-8"))
    assert stored["requests_today"] == 1
    assert stored["fetched"] == [], "a crashed request fetched nothing"


def test_the_ceilings_hold_across_restarts(tmp_path):
    """A crash loop gets the publication's whole budget once, not once per start.

    The **retry** ceiling binds first here — four attempts, not six requests —
    because `retries_this_publication` is persisted too. That counter was the
    other half of the bypass: resetting it on each start gave a crash loop four
    fresh attempts every time, and the daily ceiling was the only thing left
    holding."""
    path = tmp_path / "ledger.json"
    calls = 0
    for _ in range(MAX_REQUESTS_PER_DAY + 4):
        adapter, _ = make([ClientFailure("connect_timeout")], ledger=CeilingLedger(path))
        adapter.produce()
        calls += adapter.transport_calls
    assert calls == 1 + MAX_RETRIES_PER_PUBLICATION, calls
    assert calls < MAX_REQUESTS_PER_DAY, "the retry ceiling binds before the daily one"
    final = json.loads(path.read_text(encoding="utf-8"))
    assert final["requests_today"] == 1 + MAX_RETRIES_PER_PUBLICATION
    assert final["retries_this_publication"] == 1 + MAX_RETRIES_PER_PUBLICATION
    assert final["request_day"] == "2026-12-03"


@pytest.mark.parametrize("content", [
    "{ not json",
    '{"requests_today": -1}',
    '{"requests_today": 1.5}',
    '{"fetched": ["not-a-date"]}',
    '{"request_day": "neither"}',
    '["a list"]',
])
def test_an_unreadable_ledger_refuses_rather_than_resetting_the_counters(tmp_path, content):
    """Starting from zero on a bad read is the very bypass the ledger closes:
    it would hand back a full day's budget on every failed read."""
    path = tmp_path / "ledger.json"
    path.write_text(content, encoding="utf-8")
    with pytest.raises(LedgerUnreadable):
        EcbFxAdapter(calendar=CALENDAR, ledger=CeilingLedger(path))


def test_an_unwritable_ledger_refuses_to_start(tmp_path):
    """Fail closed: counters that cannot be stored cannot hold a ceiling, so the
    adapter refuses at construction rather than after spending a request."""
    class Unwritable:
        def load(self):
            return {}

        def save(self, **_kwargs):
            raise PermissionError("read-only file system")

    with pytest.raises(LedgerNotWritable, match="not writable"):
        EcbFxAdapter(calendar=CALENDAR, ledger=Unwritable())


def test_a_ledger_that_fails_before_the_request_makes_no_request():
    """The spend is recorded before the request. If it cannot be recorded, the
    request does not happen: a permanent fault, not a retry loop."""
    class FailsOnSecondSave:
        def __init__(self):
            self.saves = 0

        def load(self):
            return {}

        def save(self, **_kwargs):
            self.saves += 1
            # The first save is the construction-time writability probe.
            if self.saves > 1:
                raise OSError("no space left on device")

    ledger = FailsOnSecondSave()
    adapter, _ = make(serving(), ledger=ledger)
    assert adapter.produce() == ()
    assert adapter.transport_calls == 0, "no request was made"
    assert adapter.requests_today == 0, "and none was counted"
    assert adapter.last_fault is not None
    assert adapter.last_fault.reason == "ceiling_ledger_unwritable"
    assert adapter.last_fault.fault_class is FaultClass.CONTRACT_VIOLATION
    assert adapter.state == "failed_permanent", "an operator must fix storage, not a retry"


def test_a_ledger_that_fails_after_the_request_suspends_the_source():
    """The request is already spent, so the value is kept and the source stops:
    no further request is made against counters that are no longer durable."""
    class FailsAfterTwo:
        def __init__(self):
            self.saves = 0

        def load(self):
            return {}

        def save(self, **_kwargs):
            self.saves += 1
            # 1 = the probe, 2 = the pre-request spend, 3 = after success.
            if self.saves > 2:
                raise OSError("no space left on device")

    adapter, context = make(serving(), ledger=FailsAfterTwo())
    observations = adapter.produce()
    assert len(observations) == 1, "a validly fetched value is not discarded"
    assert adapter.suspended_reason is not None
    assert adapter.suspended_reason.startswith("ceiling_ledger_unwritable")
    context.clock.advance_ms(24 * 60 * 60 * 1000)
    assert adapter.produce() == ()
    assert adapter.transport_calls == 1, "a suspended source makes no further request"


def test_a_missing_ledger_is_a_first_run_not_a_failure(tmp_path):
    adapter = EcbFxAdapter(calendar=CALENDAR, ledger=CeilingLedger(tmp_path / "nested" / "ledger.json"))
    assert adapter.fetched_publications == set()
    assert adapter.requests_today == 0


def test_the_counter_resets_on_a_new_day_but_the_publication_does_not():
    adapter, context = make(serving())
    assert len(adapter.produce()) == 1
    assert adapter.requests_today == 1
    context.clock.advance_ms(24 * 60 * 60 * 1000)
    assert len(adapter.produce()) == 1, "a new publication is due"
    assert adapter.requests_today == 1, "the daily counter started again"


# ------------------------------------------------------------ suspension (W-A)
@pytest.mark.parametrize("status, expected", [(429, "provider_rate_limited"), (403, "provider_forbidden")])
def test_a_throttle_or_a_refusal_suspends_the_source(status, expected):
    adapter, context = make([FakeResponse(status=status, body=b"")])
    assert adapter.produce() == ()
    assert adapter.suspended_reason == expected
    context.clock.advance_ms(600_000)
    assert adapter.produce() == ()
    assert adapter.transport_calls == 1, "a suspended source makes no further request"
    if adapter.state == "failed_permanent":
        # 403 is AUTH_FAILURE, which is permanent: the base class stops calling
        # `_produce` at all, so the suspension is recorded and nothing is
        # deferred. Both ways of refusing to ask again are acceptable; what must
        # not happen is another request.
        assert adapter.deferrals[DEFERRED_SUSPENDED] == 0
    else:
        assert adapter.deferrals[DEFERRED_SUSPENDED] == 1


def test_suspension_can_be_declared_for_licensing_evidence():
    """L-C5: contrary licensing evidence suspends the source. Stored history
    keeps its provenance, which is the store's business, not the adapter's."""
    adapter, _ = make(serving())
    adapter.suspend("third_party_data_evidence")
    assert adapter.produce() == ()
    assert adapter.suspended_reason == "third_party_data_evidence"
    assert adapter.transport_calls == 0


# ------------------------------------------------- S5: the transport fault set
@pytest.mark.parametrize("reason", [
    "tls_handshake_failed",          # T-1
    "dns_resolution_failed",         # T-2
    "connection_reset_mid_response", # T-3
    "redirect_refused",              # T-4
    "egress_host_not_allowed",       # T-5
])
def test_each_transport_fault_is_recorded_and_stores_no_value(reason):
    """T-1 to T-5: a fault, backoff applied, **no partial or unvalidated value**,
    and the previous value's age untouched because nothing was produced."""
    adapter, _ = make([ClientFailure(reason)])
    # `produce()` records a fault and returns nothing rather than raising at the
    # service (base.produce), so the evidence is the recorded fault.
    assert adapter.produce() == (), "no partial or unvalidated value"
    assert adapter.retries_this_publication == 1
    assert adapter.fetched_publications == set(), "nothing was marked fetched"
    assert adapter.last_fault is not None and adapter.last_fault.reason == reason
    permanent = reason in ("redirect_refused", "egress_host_not_allowed")
    if permanent:
        # A redirect off the allowlisted host, and a host that is not on the
        # allowlist, are **contract violations**: retrying does not make a
        # forbidden destination allowed, so there is no backoff to apply and the
        # source stops for an operator (AD-5 §7.2, T-4, T-5).
        assert adapter.state == "failed_permanent"
        assert adapter.next_attempt_ms is None, "a permanent class has no retry"
    else:
        assert adapter.state == "degraded"
        assert adapter.next_attempt_ms is not None, "backoff applied"


def test_a_redirect_off_the_allowlisted_host_never_reaches_a_connection():
    """T-4 and T-5: the refusal is the allowlist's, not the client's goodwill.
    The fake enforces it in the same position the real client does."""
    transport = FakeEcb(steps=serving(), host="data.ecb.europa.eu")
    adapter = EcbFxAdapter(transport=transport, calendar=CALENDAR)
    context = AdapterContext(source_id=adapter.source_id, clock=ManualClock(ms("2026-12-04T17:00:00")),
                             sink=_Sink(), cancellation=CancellationSignal(), metrics=NullMetrics())
    adapter.start(context)
    assert adapter.produce() == ()
    assert adapter.last_fault is not None
    assert adapter.fetched_publications == set()


@pytest.mark.parametrize("status", [400, 404, 500, 503])
def test_an_http_error_is_a_recorded_fault_and_never_a_value(status):
    """T-6, the status half."""
    adapter, _ = make([FakeResponse(status=status, body=clean_csv("2026-12-03"))])
    assert adapter.produce() == ()
    assert adapter.last_fault is not None, "the status is recorded as a fault"
    assert adapter.fetched_publications == set()


@pytest.mark.parametrize("content_type, body", [
    ("text/html", b"<html><body>ECB</body></html>"),
    ("text/csv", b"<html>not csv at all</html>"),
    ("text/csv", b""),
    ("text/csv", b"KEY,TIME_PERIOD,OBS_VALUE\n"),
    ("text/csv", b"KEY,TIME_PERIOD,OBS_VALUE\nEXR.D.USD.EUR.SP00.A,2026-12-04,not-a-number\n"),
    ("text/csv", b"KEY,TIME_PERIOD,OBS_VALUE\nEXR.D.JPY.EUR.SP00.A,2026-12-04,1.0734\n"),
    ("text/csv", b"KEY,TIME_PERIOD,OBS_VALUE\nEXR.D.USD.EUR.SP00.A,2026-12-04,1.0734\nEXR.D.USD.EUR.SP00.A,2026-12-03,1.07\n"),
])
def test_a_malformed_body_is_a_whole_response_rejection(content_type, body):
    """T-6, the body half: never a best-effort parse (AD-5 §7.3)."""
    adapter, _ = make([FakeResponse(content_type=content_type, body=body)])
    assert adapter.produce() == ()
    assert adapter.last_fault is not None
    assert adapter.fetched_publications == set()


@pytest.mark.parametrize("rate", ["0.49", "2.01", "10.734", "0.1073"])
def test_a_plausible_but_wrong_payload_is_refused(rate):
    """T-6's last case, and A-4's purpose: 0.50 to 2.00 rejects a decimal shift
    or an inverted quote, which is exactly what a wrong-but-parsable figure
    looks like."""
    adapter, _ = make(serving(rate))
    assert adapter.produce() == ()
    assert adapter.last_fault is not None and adapter.last_fault.reason == "implausible_rate"
    assert adapter.fetched_publications == set()


@pytest.mark.parametrize("rate", ["0.50", "2.00", "1.0", "1.07340"])
def test_a_rate_inside_the_band_is_accepted_including_its_boundaries(rate):
    adapter, _ = make(serving(rate))
    assert adapter.produce()[0].payload["rate"] == rate


def test_a_truncated_response_is_refused_even_when_its_rows_parse():
    """AD-5 §7.3: a transport that stopped at its body cap delivered a partial
    response, and a partial publication is a value nobody authorized. The body
    here is perfectly well formed -- that is the point."""
    adapter, _ = make([FakeResponse(body=clean_csv("2026-12-03"), truncated=True)])
    assert adapter.produce() == ()
    assert adapter.last_fault is not None and adapter.last_fault.reason == "truncated_response"
    assert adapter.fetched_publications == set()


def test_a_response_for_another_publication_is_refused():
    """A value stored under this publication's timestamp would be a false
    provenance statement."""
    adapter, _ = make([FakeResponse(body=clean_csv("2026-12-02"))])
    assert adapter.produce() == ()
    assert adapter.last_fault is not None and adapter.last_fault.reason == "wrong_publication_date"
    assert adapter.fetched_publications == set()


# ------------------------------------------------------------- the parser alone
def test_parse_csv_keeps_the_digits_and_refuses_everything_else():
    parsed = parse_csv(clean_csv("2026-12-04", "1.073400"))
    assert parsed.rate == "1.073400" and parsed.day == date(2026, 12, 4)
    for bad in (b"", b"KEY\n", b"\xff\xfe", "a string", None):
        with pytest.raises((AdapterFault, TypeError)):
            parse_csv(bad)


def test_the_retrieved_at_fallback_is_unreachable():
    """A-3 and D-G3-10: there is no code path that fills the timestamp from a
    clock, so a null `source_timestamp` cannot be produced at all. Asserted on
    the source text, because the claim is about an absent path."""
    import ast
    from pathlib import Path as _Path

    source = (_Path(__file__).resolve().parents[1] / "cbdc_ingestion" / "adapters" / "ecb_fx.py")
    tree = ast.parse(source.read_text(encoding="utf-8"))
    normalize = [node for node in ast.walk(tree)
                 if isinstance(node, ast.FunctionDef) and node.name == "normalize"]
    assert len(normalize) == 1
    stripped = ast.unparse(normalize[0])
    # The docstring itself says "the retrieved_at fallback is forbidden", so the
    # check is on the CODE: the docstring is dropped first, or the control would
    # flag the sentence that promises the absence.
    node = normalize[0]
    if node.body and isinstance(node.body[0], ast.Expr) and isinstance(node.body[0].value, ast.Constant):
        node.body = node.body[1:]
    body = ast.unparse(node)
    assert "source_timestamp_basis='published'" in body.replace('"', "'")
    assert "'none'" not in body, "no date-only basis is reachable"
    assert "now_ms" not in body and "retrieved" not in body
    assert "publication_instant" in stripped, "the timestamp comes from the publication date"


def test_no_observation_touches_a_bridge_or_routing_field():
    """A-8, AD-6: the payload carries the published figure and its date. There
    is no liquidity, congestion, capacity or routing field to touch."""
    adapter, _ = make(serving())
    payload = adapter.produce()[0].payload
    assert set(payload) == {"base_currency", "quote_currency", "rate_type", "rate", "publication_date"}
    for forbidden in ("liquidity", "congestion", "capacity", "allocation", "route", "policy"):
        assert not any(forbidden in key for key in payload)
